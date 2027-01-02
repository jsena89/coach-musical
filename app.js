// ==================== API EXTERNA, AUTENTICACAO GOOGLE, WEBAUTHN E PWA ====================
const SESSION_TOKEN_KEY = 'COACH_MUSICAL_SESSION_TOKEN';
const SESSION_EXPIRES_KEY = 'COACH_MUSICAL_SESSION_EXPIRES';
const BIOMETRIC_ENABLED_KEY = 'COACH_MUSICAL_BIOMETRIC_ENABLED';
const BIOMETRIC_CRED_ID_KEY = 'COACH_MUSICAL_BIOMETRIC_CRED_ID';
let GIS_INICIALIZADO = false;

function obterTokenSessao() {
  try { return localStorage.getItem(SESSION_TOKEN_KEY) || ''; } catch (e) { return ''; }
}

function salvarTokenSessao(token, expiresAt) {
  try {
    if (token) {
      localStorage.setItem(SESSION_TOKEN_KEY, token);
      if (expiresAt) {
        localStorage.setItem(SESSION_EXPIRES_KEY, String(expiresAt));
      }
    } else {
      localStorage.removeItem(SESSION_TOKEN_KEY);
      localStorage.removeItem(SESSION_EXPIRES_KEY);
    }
  } catch (e) {}
}

function decodificarExpiracaoToken(token) {
  try {
    const partes = String(token || '').split('.');
    if (partes.length !== 2) return 0;
    let b64 = partes[0].replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4 !== 0) b64 += '=';
    const payload = JSON.parse(atob(b64));
    return payload && payload.exp ? Number(payload.exp) * 1000 : 0;
  } catch (e) {
    return 0;
  }
}

function temSessaoLocalValida() {
  if (window.CoachFirebase && typeof window.CoachFirebase.obterUsuarioAtual === 'function') {
    return Boolean(window.CoachFirebase.obterUsuarioAtual());
  }
  return false;
}

function uint8ArrayParaBase64(bytes) {
  let binario = '';
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  for (let i = 0; i < arr.length; i++) {
    binario += String.fromCharCode(arr[i]);
  }
  return btoa(binario);
}

function base64ParaUint8Array(b64) {
  const binario = atob(String(b64 || ''));
  const bytes = new Uint8Array(binario.length);
  for (let i = 0; i < binario.length; i++) {
    bytes[i] = binario.charCodeAt(i);
  }
  return bytes;
}

function suportaWebAuthn() {
  return Boolean(
    window.isSecureContext &&
    typeof window.PublicKeyCredential !== 'undefined' &&
    navigator.credentials &&
    typeof navigator.credentials.create === 'function' &&
    typeof navigator.credentials.get === 'function'
  );
}

async function biometriaDisponivelNoAparelho() {
  if (!suportaWebAuthn()) return false;
  try {
    if (typeof PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === 'function') {
      return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    }
    return true;
  } catch (e) {
    return false;
  }
}

function biometriaAtivadaNoAparelho() {
  try {
    return localStorage.getItem(BIOMETRIC_ENABLED_KEY) === '1' &&
      Boolean(localStorage.getItem(BIOMETRIC_CRED_ID_KEY));
  } catch (e) {
    return false;
  }
}

function erroEhSessaoInvalida(msg) {
  const txt = String(msg || '').toLowerCase();
  return txt.indexOf('sessão') !== -1 ||
    txt.indexOf('token de sessão') !== -1 ||
    txt.indexOf('assinatura de sessão') !== -1 ||
    txt.indexOf('payload de sessão') !== -1 ||
    txt.indexOf('acesso restrito') !== -1;
}

async function chamarApi(action, payload) {
  if (!window.CoachFirebase || typeof window.CoachFirebase.executarAcao !== 'function') {
    throw new Error('Firebase ainda está inicializando. Tente novamente em instantes.');
  }
  try {
    return await window.CoachFirebase.executarAcao(action, payload);
  } catch (err) {
    const errMsg = (err && err.message) ? err.message : String(err);
    if (action !== 'login' && erroEhSessaoInvalida(errMsg)) {
      exibirTelaLogin(errMsg);
    }
    throw new Error(errMsg);
  }
}

function registrarServiceWorker() {
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function() {
      navigator.serviceWorker.register('./sw.js').catch(function() {});
    });
  }
}

function definirFeedbackAuth(statusTxt, erroTxt) {
  const statusEl = document.getElementById('authStatus');
  const errEl = document.getElementById('authError');
  if (statusEl) statusEl.textContent = statusTxt || '';
  if (errEl) {
    if (erroTxt) {
      errEl.textContent = erroTxt;
      errEl.style.display = 'block';
    } else {
      errEl.textContent = '';
      errEl.style.display = 'none';
    }
  }
}

function exibirLinkAbrirNoNavegador() {
  const link = document.getElementById('authOpenBrowserLink');
  if (!link) return;
  const standaloneUrl = new URL(window.location.href);
  if (standaloneUrl.hostname === '127.0.0.1') standaloneUrl.hostname = 'localhost';
  link.href = standaloneUrl.toString();
  link.style.display = 'inline-flex';
}

function exibirTelaLogin(mensagemErro) {
  document.body.classList.add('app-locked');
  const overlay = document.getElementById('authOverlay');
  const modeGoogle = document.getElementById('authModeGoogle');
  const modeBio = document.getElementById('authModeBiometric');
  const loading = document.getElementById('loadingScreen');
  if (loading) loading.style.display = 'none';
  if (!overlay) return;

  overlay.style.display = 'flex';
  if (modeGoogle) modeGoogle.style.display = 'block';
  if (modeBio) modeBio.style.display = 'none';
  definirFeedbackAuth('', mensagemErro || '');

  if (window.self !== window.top) {
    exibirLinkAbrirNoNavegador();
  }
}

function exibirTelaBloqueioBiometrico() {
  document.body.classList.add('app-locked');
  const overlay = document.getElementById('authOverlay');
  const modeGoogle = document.getElementById('authModeGoogle');
  const modeBio = document.getElementById('authModeBiometric');
  const loading = document.getElementById('loadingScreen');
  if (loading) loading.style.display = 'none';
  if (!overlay) return;

  overlay.style.display = 'flex';
  if (modeGoogle) modeGoogle.style.display = 'none';
  if (modeBio) modeBio.style.display = 'block';
  definirFeedbackAuth('', '');

  setTimeout(function() {
    desbloquearComBiometria(true);
  }, 150);
}

function alternarParaLoginGoogle() {
  exibirTelaLogin('');
}

function ocultarTelaBloqueio() {
  document.body.classList.remove('app-locked');
  const overlay = document.getElementById('authOverlay');
  if (overlay) overlay.style.display = 'none';
}

function ocultarTelaLogin() {
  ocultarTelaBloqueio();
}

async function entrarComGoogleApp() {
  const btn = document.getElementById('btnEntrarGoogle');
  if (!window.CoachFirebase) {
    definirFeedbackAuth('', 'Aguarde um instante enquanto o Firebase termina de carregar.');
    return;
  }

  definirFeedbackAuth('Abrindo login Google...', '');
  if (btn) btn.disabled = true;

  try {
    await window.CoachFirebase.entrarComGoogle();
    definirFeedbackAuth('', '');
    ocultarTelaBloqueio();
    carregarDadosAplicativo();
  } catch (err) {
    const code = err && err.code ? String(err.code) : '';
    if (
      code === 'auth/popup-blocked' ||
      code === 'auth/popup-closed-by-user' ||
      code === 'auth/cancelled-popup-request' ||
      code === 'auth/unauthorized-domain'
    ) {
      exibirLinkAbrirNoNavegador();
    }
    definirFeedbackAuth('', (err && err.message) ? err.message : 'Falha ao autenticar com o Google.');
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function desbloquearComBiometria(automatico) {
  const btn = document.getElementById('btnUnlockBiometric');
  const credIdB64 = (function() {
    try { return localStorage.getItem(BIOMETRIC_CRED_ID_KEY) || ''; } catch (e) { return ''; }
  })();

  if (!suportaWebAuthn() || !credIdB64) {
    exibirTelaLogin('Biometria indisponível neste navegador. Entre com sua conta Google.');
    return;
  }

  if (btn) btn.disabled = true;
  definirFeedbackAuth('Aguardando confirmação biométrica...', '');

  try {
    const challenge = new Uint8Array(32);
    crypto.getRandomValues(challenge);

    const publicKey = {
      challenge: challenge,
      allowCredentials: [
        {
          type: 'public-key',
          id: base64ParaUint8Array(credIdB64),
          transports: ['internal']
        }
      ],
      userVerification: 'required',
      timeout: 60000
    };

    if (window.location.hostname) {
      publicKey.rpId = window.location.hostname;
    }

    const assertion = await navigator.credentials.get({ publicKey: publicKey });
    if (!assertion) {
      throw new Error('Biometria não confirmada.');
    }

    definirFeedbackAuth('', '');
    ocultarTelaBloqueio();
    carregarDadosAplicativo();
  } catch (err) {
    if (automatico) {
      definirFeedbackAuth('', '');
    } else {
      definirFeedbackAuth('', 'Não foi possível validar a digital. Tente novamente ou entre com o Google.');
    }
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function ativarBiometriaDispositivo() {
  const btn = document.getElementById('btnToggleBiometria');
  const disponivel = await biometriaDisponivelNoAparelho();
  if (!disponivel) {
    mostrarToast('Biometria indisponível neste aparelho ou conexão (requer HTTPS e sensor local).');
    atualizarSecaoSegurancaUI();
    return;
  }

  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Aguardando biometria...';
  }

  try {
    const challenge = new Uint8Array(32);
    crypto.getRandomValues(challenge);
    const userId = new Uint8Array(16);
    crypto.getRandomValues(userId);

    const emailUsuario = (APP_STATE && APP_STATE.email) ? APP_STATE.email : 'proprietario@palcolab';
    const rp = { name: 'PalcoLab' };
    if (window.location.hostname) {
      rp.id = window.location.hostname;
    }

    const credential = await navigator.credentials.create({
      publicKey: {
        challenge: challenge,
        rp: rp,
        user: {
          id: userId,
          name: emailUsuario,
          displayName: 'PalcoLab'
        },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 },
          { type: 'public-key', alg: -257 }
        ],
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          userVerification: 'required'
        },
        timeout: 60000,
        attestation: 'none'
      }
    });

    if (!credential || !credential.rawId) {
      throw new Error('Credencial biométrica não retornada.');
    }

    localStorage.setItem(BIOMETRIC_CRED_ID_KEY, uint8ArrayParaBase64(new Uint8Array(credential.rawId)));
    localStorage.setItem(BIOMETRIC_ENABLED_KEY, '1');
    mostrarToast('Desbloqueio por digital ativado neste aparelho');
  } catch (err) {
    mostrarToast('Não foi possível ativar a digital: ' + (err && err.message ? err.message : 'operação cancelada'));
  } finally {
    if (btn) btn.disabled = false;
    atualizarSecaoSegurancaUI();
  }
}

function desativarBiometriaDispositivo() {
  try {
    localStorage.removeItem(BIOMETRIC_ENABLED_KEY);
    localStorage.removeItem(BIOMETRIC_CRED_ID_KEY);
  } catch (e) {}
  atualizarSecaoSegurancaUI();
  mostrarToast('Desbloqueio por digital desativado neste aparelho');
}

function alternarBiometriaDispositivo() {
  if (biometriaAtivadaNoAparelho()) {
    desativarBiometriaDispositivo();
  } else {
    ativarBiometriaDispositivo();
  }
}

async function atualizarSecaoSegurancaUI() {
  const badge = document.getElementById('secBioBadge');
  const desc = document.getElementById('secBioDesc');
  const btn = document.getElementById('btnToggleBiometria');
  const info = document.getElementById('secSessionInfo');
  if (!badge || !btn) return;

  const ativada = biometriaAtivadaNoAparelho();
  const disponivel = await biometriaDisponivelNoAparelho();

  if (ativada) {
    badge.textContent = 'Ativada';
    badge.className = 'pill pill-ok';
    btn.textContent = 'Desativar desbloqueio por digital';
    btn.className = 'btn';
    btn.disabled = false;
    if (desc) desc.textContent = 'O desbloqueio local por digital ou biometria está ativo neste aparelho.';
  } else if (!disponivel) {
    badge.textContent = 'Indisponível';
    badge.className = 'pill';
    btn.textContent = 'Digital indisponível neste aparelho';
    btn.className = 'btn';
    btn.disabled = true;
    if (desc) desc.textContent = 'Este navegador ou aparelho não possui autenticador biométrico local disponível (ou não está em HTTPS).';
  } else {
    badge.textContent = 'Desativada';
    badge.className = 'pill';
    btn.textContent = 'Ativar desbloqueio por digital';
    btn.className = 'btn btn-primary';
    btn.disabled = false;
    if (desc) desc.textContent = 'Ative o desbloqueio local por digital ou biometria neste aparelho para exigir confirmação antes de exibir seus dados.';
  }

  if (info) {
    const u = (window.CoachFirebase && window.CoachFirebase.obterUsuarioAtual) ? window.CoachFirebase.obterUsuarioAtual() : null;
    info.textContent = u ? ('Conectado como ' + u.email + ' via Firebase Auth (Firestore Cloud).') : '';
  }
}

function limparEstadoLocalAoSair() {
  salvarTokenSessao('');
  try { localStorage.removeItem(CACHE_KEY); } catch (e) {}
  APP_STATE = null;
  document.querySelectorAll('.view').forEach(function(v) { v.classList.remove('active'); });
  if (window.CoachFirebase && typeof window.CoachFirebase.sair === 'function') {
    window.CoachFirebase.sair().catch(function() {});
  }
  if (typeof TUNER_ATIVO !== 'undefined' && TUNER_ATIVO) pararAfinadorVocal();
  if (typeof METRO_RODANDO !== 'undefined' && METRO_RODANDO) pararMetronomo();
  if (typeof VOC_RODANDO !== 'undefined' && VOC_RODANDO) pararVocalize();
  if (typeof STAGE_ATIVO !== 'undefined' && STAGE_ATIVO) fecharModoEnsaio();
  if (typeof descartarGravacaoAudio === 'function') descartarGravacaoAudio();
  fecharMenuMobile();
}

async function sairDaSessao() {
  const ok = await confirmarAcao('Deseja sair da sua conta neste dispositivo?', 'Sair da conta', 'Sair');
  if (!ok) return;
  limparEstadoLocalAoSair();
  exibirTelaLogin('');
}

async function revogarTodasSessoes() {
  const ok = await confirmarAcao('Encerrar todas as sessões ativas em todos os dispositivos? Você precisará fazer login novamente com o Google.', 'Encerrar sessões', 'Encerrar todas');
  if (!ok) return;
  const btn = document.getElementById('btnRevogarSessoes');
  if (btn) { btn.disabled = true; btn.textContent = 'Encerrando...'; }

  chamarApi('revogarTodasSessoes')
    .then(function() {
      if (btn) { btn.disabled = false; btn.textContent = 'Encerrar todas as sessões'; }
      limparEstadoLocalAoSair();
      exibirTelaLogin('Todas as sessões foram encerradas. Faça login novamente.');
    })
    .catch(function(err) {
      if (btn) { btn.disabled = false; btn.textContent = 'Encerrar todas as sessões'; }
      mostrarToast('Erro: ' + (err && err.message ? err.message : 'não foi possível encerrar sessões'));
    });
}

const CACHE_KEY = 'COACH_MUSICAL_CACHE_V12';
const THEME_KEY = 'COACH_MUSICAL_THEME';
const SIDEBAR_KEY = 'COACH_MUSICAL_SIDEBAR_COLLAPSED';

const EMOJIS_INST = {
  'Guitarra': '🎸', 'Bateria': '🥁', 'Piano': '🎹', 'Violão': '🎵',
  'Voz': '🎤', 'Ukulele': '🪕', 'Kalimba': '🪘', 'Baixo': '🎸',
  'Teoria Musical': '🎼', 'GarageBand': '🎛️', 'Escuta Ativa': '🎧'
};

const CORES_ESTUDIO = [
  '#facc15', '#ef4444', '#f97316', '#22c55e', '#10b981', '#06b6d4',
  '#3b82f6', '#8b5cf6', '#ec4899', '#e4e4e7', '#a1a1aa', '#fbbf24'
];

const NOTAS_CROMATICAS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const NOMES_GRAUS = ['T', '2m', '2M', '3m', '3M', '4', '5b', '5', '6m', '6M', '7m', '7M'];

const TONALIDADES_LISTA = [
  'C', 'Cm', 'C#', 'C#m', 'D', 'Dm', 'Eb', 'Ebm', 'E', 'Em',
  'F', 'Fm', 'F#', 'F#m', 'G', 'Gm', 'Ab', 'Abm', 'A', 'Am',
  'Bb', 'Bbm', 'B', 'Bm'
];

const ESTILOS_MUSICAIS = [
  'Rock', 'Pop Rock', 'Rock Nacional', 'Anos 80 e 90', 'Pop',
  'Sertanejo', 'Forró', 'Pagode', 'Samba', 'Axé', 'MPB',
  'Reggae', 'Folk / Acústico', 'Hard Rock', 'Metal', 'Grunge',
  'Blues', 'Funk / Soul', 'Indie', 'Jazz', 'Outro'
];

const LISTAS_REPERTORIO_PADRAO = [
  'Banda de Rock', 'Voz e Violão', 'Festas e Aniversários', 'Luau', 'Estudo'
];

const STATUS_REPERTORIO = ['Não iniciado', 'Estudando', 'Toca com guia', 'Pronto para banda'];

const IMPROVISO_ESPECIFICO = {
  'Voz': [
    { nivel: 'Básico', titulo: 'Controle de Dinâmica em 3 Níveis', bpmMin: 74, bpmMax: 92, compasso: 4, usaAcordes: false, foco: 'Execute 4 compassos em piano (suave), 4 em mezzo-forte e 4 em forte sobre um refrão conhecido ou sílabas neutras, mantendo a afinação estável.', dica: 'Apoie a saída de ar antes do aumento de intensidade.' },
    { nivel: 'Básico', titulo: 'Improviso Rítmico com Sílabas', bpmMin: 84, bpmMax: 104, compasso: 4, usaAcordes: false, foco: 'Restrinja a melodia a 2 ou 3 notas confortáveis e crie variações rítmicas usando sílabas percussivas com pausas definidas entre frases.', dica: 'Alterne colcheias e pausas no tempo 1 para variar a entrada.' },
    { nivel: 'Básico', titulo: 'Sustentação e Crescendo sobre Pedal', bpmMin: 68, bpmMax: 84, compasso: 4, usaAcordes: false, foco: 'Toque a nota de apoio e sustente frases de 4 tempos aplicando crescendo gradual até o tempo 3 e decrescendo no tempo 4.', dica: 'Evite oscilação de afinação nas transições de volume.' },
    { nivel: 'Intermediário', titulo: 'Harmonização em Segunda Voz (Terça Acima)', bpmMin: 80, bpmMax: 100, compasso: 4, usaAcordes: false, foco: 'Selecione uma música do repertório e construa uma linha vocal paralela uma terça acima da melodia principal durante o refrão.', dica: 'Ajuste entre terça maior e menor conforme o acorde do compasso.' },
    { nivel: 'Intermediário', titulo: 'Back Phrasing (Deslocamento Rítmico)', bpmMin: 76, bpmMax: 96, compasso: 4, usaAcordes: false, foco: 'Cante a primeira estrofe de uma música conhecida atrasando levemente o ataque das frases em relação à cabeça do tempo.', dica: 'Grave 20 segundos para verificar precisão rítmica e naturalidade.' },
    { nivel: 'Avançado', titulo: 'Alternância de Registros (Peito e Cabeça)', bpmMin: 82, bpmMax: 105, compasso: 4, usaAcordes: false, foco: 'Alterne frases curtas no registro grave (compassos 1-2) com respostas no registro agudo em voz mista ou cabeça (compassos 3-4).', dica: 'Mantenha volume homogêneo na passagem entre registros.' }
  ],
  'Bateria': [
    { nivel: 'Básico', titulo: 'Estrutura 3 + 1 (Virada no Compasso 4)', bpmMin: 78, bpmMax: 98, compasso: 4, usaAcordes: false, foco: 'Execute 3 compassos de groove constante e improvise uma virada diferente no compasso 4 retornando ao prato no tempo 1.', dica: 'Mantenha a marcação de pulso no chimbal durante a virada.' },
    { nivel: 'Básico', titulo: 'Alternância de Textura (Chimbal e Ride)', bpmMin: 84, bpmMax: 106, compasso: 4, usaAcordes: false, foco: 'Alterne 4 compassos no chimbal fechado com 4 compassos no prato de condução, mantendo o andamento fixo.', dica: 'Controle a dinâmica da caixa sem alterar o BPM.' },
    { nivel: 'Intermediário', titulo: 'Variação de Bumbo e Ghost Notes', bpmMin: 82, bpmMax: 102, compasso: 4, usaAcordes: false, foco: 'Fixe a caixa nos tempos 2 e 4 enquanto improvisa padrões de bumbo e notas fantasmas em baixo volume na caixa.', dica: 'Ative o Gap Click no metrônomo para validar precisão de tempo.' },
    { nivel: 'Intermediário', titulo: 'Adaptação de Groove por Timbre de Kit', bpmMin: 88, bpmMax: 112, compasso: 4, usaAcordes: false, foco: 'Selecione um kit diferente na Roland TD-07DMK (funk, jazz ou eletrônico) e construa um groove compatível com a sonoridade.', dica: 'Altere a peça principal de condução a cada 8 compassos.' },
    { nivel: 'Avançado', titulo: 'Viradas Lineares (Mãos e Bumbo)', bpmMin: 86, bpmMax: 115, compasso: 4, usaAcordes: false, foco: 'Improvise viradas de 2 tempos sem golpes simultâneos, intercalando grupos de 2 notas nas mãos e 1 ou 2 no bumbo.', dica: 'Priorize separação rítmica limpa antes de aumentar a velocidade.' }
  ],
  'Violão': [
    { nivel: 'Básico', titulo: 'Dinâmica de Batida (Abafado e Aberto)', bpmMin: 88, bpmMax: 108, compasso: 4, usaAcordes: true, foco: 'Execute a progressão alternando 1 ciclo com batida percussiva abafada e 1 ciclo com batida aberta de refrão.', dica: 'Mantenha o movimento contínuo da mão direita nas trocas.' },
    { nivel: 'Básico', titulo: 'Dedilhado Livre com Variação de Padrão', bpmMin: 68, bpmMax: 84, compasso: 4, usaAcordes: true, foco: 'Toque a tônica no polegar e varie a ordem dos dedos I-M-A nas cordas agudas sem interromper o pulso.', dica: 'Teste variações sus2 e add9 retirando um dedo do acorde.' },
    { nivel: 'Intermediário', titulo: 'Baixarias de Transição entre Acordes', bpmMin: 78, bpmMax: 96, compasso: 4, usaAcordes: true, foco: 'Nos tempos 3 e 4 de cada compasso, crie notas de ligação nos bordões conectando a tônica atual à próxima.', dica: 'Reduza o volume das cordas agudas para destacar a linha de baixo.' }
  ],
  'Guitarra': [
    { nivel: 'Básico', titulo: 'Riff Rítmico com Palm Mute', bpmMin: 86, bpmMax: 112, compasso: 4, usaAcordes: true, foco: 'Construa um riff de 1 compasso alternando notas abafadas na corda grave com power chords sobre a progressão.', dica: 'Controle o silêncio entre os ataques para manter a distorção limpa.' },
    { nivel: 'Básico', titulo: 'Fraseado com Restrição de 3 Notas', bpmMin: 74, bpmMax: 94, compasso: 4, usaAcordes: true, foco: 'Limite o improviso a 3 notas vizinhas da escala sugerida, explorando variações rítmicas, bends curtos e pausas.', dica: 'Varie a acentuação e a duração de cada nota.' },
    { nivel: 'Intermediário', titulo: 'Base e Frase Intercaladas', bpmMin: 84, bpmMax: 106, compasso: 4, usaAcordes: true, foco: 'Ataque o acorde no tempo 1 e preencha os tempos 3 e 4 com frase curta ou double stop.', dica: 'Mantenha o equilíbrio de volume entre acorde e melodia.' }
  ],
  'Piano': [
    { nivel: 'Básico', titulo: 'Condução por Inversões Próximas', bpmMin: 74, bpmMax: 92, compasso: 4, usaAcordes: true, foco: 'Toque a progressão usando inversões na mão direita para reduzir ao mínimo o deslocamento entre acordes.', dica: 'Sustente a tônica na mão esquerda e ouça a voz mais aguda.' },
    { nivel: 'Básico', titulo: 'Arpejo Quebrado com Pedal Sincopado', bpmMin: 66, bpmMax: 82, compasso: 4, usaAcordes: true, foco: 'Distribua as notas dos acordes em arpejos na mão direita mantendo o baixo estável na esquerda.', dica: 'Troque o pedal de sustain imediatamente após cada mudança harmônica.' },
    { nivel: 'Intermediário', titulo: 'Acompanhamento na Esquerda e Melodia na Direita', bpmMin: 80, bpmMax: 98, compasso: 4, usaAcordes: true, foco: 'Fixe tônica e quinta na mão esquerda e improvise motivos melódicos de 3 ou 4 notas na mão direita.', dica: 'Crie pausas definidas entre os motivos.' }
  ],
  'Baixo': [
    { nivel: 'Básico', titulo: 'Groove Tônica, Quinta e Oitava', bpmMin: 78, bpmMax: 98, compasso: 4, usaAcordes: true, foco: 'Construa a linha usando tônica, quinta e oitava, alternando notas curtas (staccato) e longas (legato).', dica: 'Alinhe os ataques principais com os tempos 1 e 3.' },
    { nivel: 'Intermediário', titulo: 'Aproximação Cromática e Virada no Compasso 4', bpmMin: 84, bpmMax: 104, compasso: 4, usaAcordes: true, foco: 'Mantenha a condução direta nos 3 primeiros compassos e faça uma passagem cromática ou pentatônica no compasso 4.', dica: 'Mantenha o abafamento das cordas soltas durante as passagens.' }
  ],
  'Ukulele': [
    { nivel: 'Básico', titulo: 'Levada com Abafamento Percussivo', bpmMin: 84, bpmMax: 104, compasso: 4, usaAcordes: true, foco: 'Combine a batida Island Strum com abafamento seco nos tempos 2 e 4 sobre a progressão.', dica: 'Mantenha o pulso constante durante as trocas.' },
    { nivel: 'Intermediário', titulo: 'Acorde e Melodia na Corda A', bpmMin: 78, bpmMax: 96, compasso: 4, usaAcordes: true, foco: 'Execute o acorde no tempo 1 e improvise pequenas notas melódicas na corda A nos tempos 2 a 4.', dica: 'Use notas da escala sugerida para retornar ao próximo acorde.' }
  ],
  'Kalimba': [
    { nivel: 'Básico', titulo: 'Arpejo sobre Nota Pedal', bpmMin: 60, bpmMax: 74, compasso: 4, usaAcordes: false, foco: 'Retorne à mesma lâmina grave a cada 4 batidas enquanto varia padrões melódicos nas lâminas agudas.', dica: 'Controle a dinâmica usando a extremidade das unhas.' },
    { nivel: 'Intermediário', titulo: 'Alternância de Polegares em 3/4', bpmMin: 64, bpmMax: 80, compasso: 3, usaAcordes: false, foco: 'Mantenha uma base repetitiva no polegar esquerdo e crie variações melódicas no polegar direito em compasso ternário.', dica: 'Destaque o tempo 1 de cada compasso.' }
  ]
};

const MODULOS_POR_EQUIP = {
  'TONEX': [
    { tipo: 'Amp', nome: 'TONEX SE — Tone Model Clean', knobs: ['Gain', 'Bass', 'Mid', 'Treble', 'Presence', 'Depth', 'Volume'] },
    { tipo: 'Amp', nome: 'TONEX SE — Tone Model Crunch / Rock', knobs: ['Gain', 'Bass', 'Mid', 'Treble', 'Presence', 'Depth', 'Volume'] },
    { tipo: 'Amp', nome: 'TONEX SE — Tone Model High Gain', knobs: ['Gain', 'Bass', 'Mid', 'Treble', 'Presence', 'Depth', 'Volume'] },
    { tipo: 'Amp', nome: 'TONEX SE — Tone Model Bass', knobs: ['Gain', 'Bass', 'Mid', 'Treble', 'Volume'] },
    { tipo: 'Amp', nome: 'ToneNET — User Tone Model', knobs: ['Gain', 'Bass', 'Mid', 'Treble', 'Presence', 'Volume'] },
    { tipo: 'Amp', nome: 'VIR Cabinet / Custom IR', knobs: ['Cab', 'Mic 1', 'Mic 2', 'Resonance'] },
    { tipo: 'Pedal', nome: 'Noise Gate', knobs: ['Threshold', 'Release', 'Depth'] },
    { tipo: 'Pedal', nome: 'Compressor (Pre/Post)', knobs: ['Threshold', 'Attack', 'Gain'] },
    { tipo: 'Pedal', nome: 'EQ Paramétrico (Pre/Post)', knobs: ['Low', 'Mid', 'Mid Freq', 'High'] },
    { tipo: 'Pedal', nome: 'Modulation (Chorus/Flanger/Phaser/Trem/Rotary)', knobs: ['Type', 'Rate', 'Depth', 'Mix'] },
    { tipo: 'Pedal', nome: 'Delay (Digital / Tape)', knobs: ['Time', 'Feedback', 'Mix'] },
    { tipo: 'Pedal', nome: 'Reverb (Spring / Room / Plate)', knobs: ['Time', 'Pre-Delay', 'Color', 'Mix'] }
  ],
  'GarageBand': [
    { tipo: 'Amp', nome: 'Small Tweed Combo', knobs: ['Gain', 'Bass', 'Mids', 'Treble', 'Presence', 'Master'] },
    { tipo: 'Amp', nome: 'Large Tweed Combo', knobs: ['Gain', 'Bass', 'Mids', 'Treble', 'Presence', 'Master'] },
    { tipo: 'Amp', nome: 'Silver Panel Combo', knobs: ['Gain', 'Bass', 'Mids', 'Treble', 'Reverb', 'Master'] },
    { tipo: 'Amp', nome: 'Large Black Panel Combo', knobs: ['Gain', 'Bass', 'Mids', 'Treble', 'Reverb', 'Master'] },
    { tipo: 'Amp', nome: 'Mini Black Panel Combo', knobs: ['Gain', 'Bass', 'Mids', 'Treble', 'Reverb', 'Master'] },
    { tipo: 'Amp', nome: 'Small Brown Panel Combo', knobs: ['Gain', 'Bass', 'Mids', 'Treble', 'Reverb', 'Master'] },
    { tipo: 'Amp', nome: 'Blues Blaster Combo', knobs: ['Gain', 'Bass', 'Mids', 'Treble', 'Presence', 'Master'] },
    { tipo: 'Amp', nome: 'British Combo', knobs: ['Gain', 'Bass', 'Mids', 'Treble', 'Presence', 'Master'] },
    { tipo: 'Amp', nome: 'British Blues Combo', knobs: ['Gain', 'Bass', 'Mids', 'Treble', 'Presence', 'Master'] },
    { tipo: 'Amp', nome: 'Boutique British Combo', knobs: ['Gain', 'Bass', 'Mids', 'Treble', 'Presence', 'Master'] },
    { tipo: 'Amp', nome: 'Vintage British Stack', knobs: ['Gain', 'Bass', 'Mids', 'Treble', 'Presence', 'Master'] },
    { tipo: 'Amp', nome: 'Modern British Stack', knobs: ['Gain', 'Bass', 'Mids', 'Treble', 'Presence', 'Master'] },
    { tipo: 'Amp', nome: 'Brown Stack', knobs: ['Gain', 'Bass', 'Mids', 'Treble', 'Presence', 'Master'] },
    { tipo: 'Amp', nome: 'Sunshine Stack / Combo', knobs: ['Gain', 'Bass', 'Mids', 'Treble', 'Presence', 'Master'] },
    { tipo: 'Amp', nome: 'Stadium Stack / Combo', knobs: ['Gain', 'Bass', 'Mids', 'Treble', 'Presence', 'Master'] },
    { tipo: 'Amp', nome: 'Modern American Stack', knobs: ['Gain', 'Bass', 'Mids', 'Treble', 'Presence', 'Master'] },
    { tipo: 'Amp', nome: 'High Octane Stack', knobs: ['Gain', 'Bass', 'Mids', 'Treble', 'Presence', 'Master'] },
    { tipo: 'Amp', nome: 'Turbo Stack', knobs: ['Gain', 'Bass', 'Mids', 'Treble', 'Presence', 'Master'] },
    { tipo: 'Amp', nome: 'Bass Amp Designer (Classic / Flip Top / Modern)', knobs: ['Gain', 'Bass', 'Mid', 'Treble', 'Master'] },
    { tipo: 'Pedal', nome: 'Tube Burner (Overdrive)', knobs: ['Drive', 'Tone', 'Level'] },
    { tipo: 'Pedal', nome: 'Vintage Drive', knobs: ['Drive', 'Tone', 'Level'] },
    { tipo: 'Pedal', nome: 'Hi-Drive', knobs: ['Gain', 'Tone', 'Level'] },
    { tipo: 'Pedal', nome: 'Double Dragon', knobs: ['Drive', 'Tone', 'Level'] },
    { tipo: 'Pedal', nome: 'Grit / Grinder / Rawk! Distortion', knobs: ['Drive', 'Tone', 'Level'] },
    { tipo: 'Pedal', nome: 'Happy Face Fuzz / Candy Fuzz', knobs: ['Fuzz', 'Tone', 'Level'] },
    { tipo: 'Pedal', nome: 'Fuzz Machine / Monster Fuzz / Octafuzz', knobs: ['Fuzz', 'Tone', 'Level'] },
    { tipo: 'Pedal', nome: 'Squash Compressor', knobs: ['Sustain', 'Level'] },
    { tipo: 'Pedal', nome: 'Noise Gate (Canal)', knobs: ['Threshold', 'Attack', 'Release'] },
    { tipo: 'Pedal', nome: 'Modern Wah / Vintage Wah', knobs: ['Pedal', 'Resonance', 'Range'] },
    { tipo: 'Pedal', nome: 'Auto Funk', knobs: ['Sensitivity', 'Cutoff', 'Mix'] },
    { tipo: 'Pedal', nome: 'Heavenly Chorus / Retro Chorus', knobs: ['Rate', 'Depth', 'Mix'] },
    { tipo: 'Pedal', nome: 'Robo Flanger', knobs: ['Rate', 'Intensity', 'Feedback'] },
    { tipo: 'Pedal', nome: 'Phaser / Phase Tripper / Vibe', knobs: ['Rate', 'Feedback', 'Mix'] },
    { tipo: 'Pedal', nome: 'Spin Box', knobs: ['Speed', 'Mix'] },
    { tipo: 'Pedal', nome: 'Retro Tremolo', knobs: ['Rate', 'Depth', 'Symmetry'] },
    { tipo: 'Pedal', nome: 'Tru-Tape Delay', knobs: ['Time', 'Feedback', 'Mix'] },
    { tipo: 'Pedal', nome: 'Blue Echo / Tie Dye Delay', knobs: ['Time', 'Repeat', 'Mix'] },
    { tipo: 'Pedal', nome: 'Spring Box (Reverb)', knobs: ['Time', 'Tone', 'Mix'] },
    { tipo: 'Pedal', nome: 'SilverVerb (Canal)', knobs: ['Size', 'Reflectivity', 'Mix'] },
    { tipo: 'Pedal', nome: 'Dr. Octave / Wham', knobs: ['Sub', 'Direct', 'Upper'] },
    { tipo: 'Pedal', nome: 'Graphic EQ / Blue EQ', knobs: ['Low', 'LowMid', 'HiMid', 'High'] }
  ],
  'Zoom G1X Four': [
    { tipo: 'Amp', nome: 'Amp Sim', knobs: ['Gain', 'Bass', 'Mid', 'Treble', 'Vol'] },
    { tipo: 'Pedal', nome: 'Drive / Distortion', knobs: ['Gain', 'Tone', 'Level'] },
    { tipo: 'Pedal', nome: 'Compressor / ZNR', knobs: ['Threshold', 'Sense', 'Level'] },
    { tipo: 'Pedal', nome: 'Modulation', knobs: ['Depth', 'Rate', 'Mix'] },
    { tipo: 'Pedal', nome: 'Delay', knobs: ['Time', 'Feedback', 'Mix'] },
    { tipo: 'Pedal', nome: 'Reverb', knobs: ['Decay', 'Tone', 'Mix'] },
    { tipo: 'Pedal', nome: 'Wah / Pedal Exp', knobs: ['Min', 'Max', 'Resonance'] }
  ],
  'Roland TD-07DMK': [
    { tipo: 'Amp', nome: 'Kit & Ambience', knobs: ['Volume', 'Ambience', 'EQ Low', 'EQ High'] },
    { tipo: 'Pedal', nome: 'Caixa (Snare)', knobs: ['Tuning', 'Muffling', 'Level'] },
    { tipo: 'Pedal', nome: 'Bumbo (Kick)', knobs: ['Tuning', 'Muffling', 'Level'] }
  ],
  'Wonder WR-120': [
    { tipo: 'Amp', nome: 'Timbre & Efeitos', knobs: ['Volume', 'Reverb', 'Chorus', 'Brilho'] }
  ],
  'Blue YetiCaster': [
    { tipo: 'Amp', nome: 'Captação Microfone', knobs: ['Ganho Mic', 'Ganho AudioBox', 'Low Cut'] }
  ]
};

const OPCOES_POR_INSTRUMENTO = {
  'Guitarra': {
    setup: ['Epiphone SG Special', 'TONEX', 'Zoom G1X Four', 'PreSonus AudioBox USB', 'iRig HD 2', 'Marshall MS-2R', 'Fone Logitech G Pro'],
    tipos: ['Prática Guiada', 'Técnica e Escalas', 'Repertório', 'Improviso', 'Gravação'],
    foco1: ['Aquecimento de dedos e pulso', 'Palhetada alternada com metrônomo', 'Digitação 1-2-3-4'],
    foco2: ['Escala, riff ou aula do nível atual', 'Música do repertório', 'Estudo no Yousician', 'Power chords e palm mute'],
    foco3: ['Improviso com metrônomo', 'Criação de riff no TONEX', 'Execução livre de repertório']
  },
  'Bateria': {
    setup: ['Roland TD-07DMK', 'Fone Audio-Technica', 'USB MIDI no iMac', 'iPad Pro'],
    tipos: ['Prática Guiada', 'Groove e Coordenação', 'Repertório', 'Prática Livre'],
    foco1: ['Rudimentos no pad ou caixa', 'Single e double strokes a 70 BPM', 'Controle de chimbal e bumbo'],
    foco2: ['Groove, coordenação e viradas', 'Música do repertório', 'Independência de pés e mãos'],
    foco3: ['Execução livre sobre andamento', 'Improviso de viradas nos tons', 'Teste de kits na Roland TD-07DMK']
  },
  'Piano': {
    setup: ['Wonder WR-120', 'USB MIDI no iMac', 'iPad Pro', 'Fone Logitech G Pro'],
    tipos: ['Prática Guiada', 'Harmonia e Acordes', 'Repertório', 'Improviso'],
    foco1: ['Independência das mãos', 'Escala maior em duas mãos', 'Aquecimento de dedos'],
    foco2: ['Acordes, inversões e leitura de cifra', 'Estudo no Yousician', 'Progressão harmônica de repertório'],
    foco3: ['Improviso sobre progressão harmônica', 'Base de teclado para gravação', 'Teste de timbres no Wonder WR-120']
  },
  'Violão': {
    setup: ['Ashland Folk', 'Blue YetiCaster', 'PreSonus AudioBox USB', 'iPad Pro'],
    tipos: ['Prática Combinada', 'Prática Guiada', 'Repertório', 'Voz e Violão'],
    foco1: ['Aquecimento vocal e batida rítmica', 'Troca de acordes abertos', 'Dedilhado com metrônomo'],
    foco2: ['Música do repertório com voz e violão', 'Batidas e dinâmica de mão direita', 'Estudo no Yousician'],
    foco3: ['Interpretação e controle de dinâmica', 'Execução de repertório de memória', 'Arranjos acústicos']
  },
  'Voz': {
    setup: ['Blue YetiCaster', 'PreSonus AudioBox USB', 'Fone Logitech G Pro', 'Ashland Folk'],
    tipos: ['Prática Combinada', 'Técnica Vocal', 'Repertório', 'Interpretação'],
    foco1: ['Aquecimento com vibração labial', 'Respiração baixa e apoio', 'Vocalizes em 5 notas'],
    foco2: ['Afinação em música do repertório', 'Canto acompanhado no violão ou piano', 'Controle de dinâmica e dicção'],
    foco3: ['Interpretação e controle de dinâmica', 'Gravação de guia vocal no GarageBand', 'Execução livre de repertório']
  },
  'Ukulele': {
    setup: ['Ukulele Acústico', 'iPad Pro'],
    tipos: ['Exploração Livre', 'Prática Guiada', 'Repertório'],
    foco1: ['Dedilhado ou levada rítmica', 'Troca de acordes básicos', 'Aquecimento rítmico'],
    foco2: ['Estudo de melodia ou nova levada', 'Transcrição auditiva de melodia', 'Escala maior no braço'],
    foco3: ['Improvisação livre', 'Criação de frases curtas', 'Execução de repertório']
  },
  'Kalimba': {
    setup: ['Kalimba'],
    tipos: ['Exploração Livre', 'Prática Guiada'],
    foco1: ['Dedilhado alternado com polegares', 'Acordes simultâneos', 'Mapeamento de lâminas'],
    foco2: ['Estudo de melodia ou nova levada', 'Transcrição auditiva de tema', 'Arpejos em compasso ternário'],
    foco3: ['Improvisação livre', 'Exploração sonora', 'Gravação de camada ambiente']
  },
  'Baixo': {
    setup: ['Baixo 4 Cordas', 'PreSonus AudioBox USB', 'iRig HD 2', 'GarageBand', 'Fone Logitech G Pro'],
    tipos: ['Prática Guiada', 'Groove e Pulso', 'Repertório', 'Improviso'],
    foco1: ['Pizzicato alternado e abafamento', 'Digitação 1-2-3-4 com metrônomo', 'Tônica e quinta no pulso'],
    foco2: ['Groove com bumbo e oitavas', 'Linha de baixo do repertório', 'Escala pentatônica para viradas'],
    foco3: ['Improviso de linha de baixo', 'Gravação de base no GarageBand']
  },
  'Teoria Musical': {
    setup: ['iPad Pro', 'Wonder WR-120', 'Galaxy S25+'],
    tipos: ['Estudo de Teoria', 'Quiz e Percepção'],
    foco1: ['Revisão de notas e intervalos', 'Percepção auditiva no Quiz'],
    foco2: ['Aula da trilha de Teoria Musical', 'Rodada de Quiz Escrito e Auditivo'],
    foco3: ['Aplicação prática no instrumento']
  },
  'GarageBand': {
    setup: ['iMac 2017', 'GarageBand', 'PreSonus AudioBox USB', 'iRig HD 2', 'Blue YetiCaster', 'TONEX', 'Fone Logitech G Pro'],
    tipos: ['Mini Gravação', 'Desafio Mensal', 'Teste de Timbre'],
    foco1: ['Definir andamento e timbre', 'Ajustar ganho na AudioBox USB', 'Configurar clique ou bateria base'],
    foco2: ['Gravar base e camada de 30 segundos', 'Registrar voz e instrumento', 'Gravação do desafio mensal'],
    foco3: ['Revisar áudio e salvar no Drive', 'Mixagem e ajustes de efeitos', 'Registrar anotações do take']
  },
  'Escuta Ativa': {
    setup: ['Fone Logitech G Pro', 'Som ambiente', 'Galaxy S25+'],
    tipos: ['Descanso Ativo', 'Análise de Repertório'],
    foco1: ['Selecionar 2 músicas do repertório', 'Definir foco analítico'],
    foco2: ['Escuta analítica por instrumento', 'Mapeamento de estrutura e dinâmica', 'Análise de timbres'],
    foco3: ['Registrar notas no repertório', 'Salvar links de referência']
  }
};

// ==================== STATE ====================
let APP_STATE = null;
let PLANO_HOJE = null;
let SENSACAO_SELECIONADA = 'Focado';
let DIARIO_VER_TODOS = false;
let DIARIO_ABERTO_ID = null;
let MUSICA_ABERTA_ID = null;
let REPERTORIO_LIMITE = 50;

let ESTUDO_INST_ATUAL = 'Guitarra';
let ESTUDO_NIVEL_ATUAL = 'Básico';
let AULA_ABERTA_ID = null;
let TONALIDADE_POR_AULA = {};
let MODO_SVG_GRAUS = false;

let IMPROVISO_NIVEL = 'Básico';
let IMPROVISO_SORTEADO = null;

let QUIZ_MODO = 'escrita';
let QUIZ_RODADA = [];
let QUIZ_IDX = 0;
let QUIZ_ACERTOS = 0;
let QUIZ_RESPONDIDA = false;

let TIMBRE_MODULOS_ATUAIS = [];
let TIMBRE_SO_FAVORITOS = false;

let MUSICA_UPLOAD_CIFRA_ID = null;
let MUSICA_BPM_ATUAL = 110;
let TRANSP_POR_MUSICA = {};
let ULTIMA_RESPOSTA_COACH = null;

// Vocalize State
let VOC_RODANDO = false;
let VOC_TIMER_ID = null;
let VOC_ROOT_ATUAL = 48; // C3
let VOC_DIR_ATUAL = 1;
let VOC_STEP_IDX = -1;
let VOC_BPM = 105;

// Tuner State
let TUNER_ATIVO = false;
let TUNER_STREAM = null;
let TUNER_SOURCE = null;
let TUNER_ANALYSER = null;
let TUNER_RAF_ID = null;
let TUNER_HISTORY = [];

let BLOCOS_MIN = { 1: 5, 2: 15, 3: 10 };
let BLOCO_ATUAL = 1;
let SEGUNDOS_RESTANTES = 300;
let SEGUNDOS_PRATICADOS = 0;
let TIMER_ID = null;

// Lookahead Web Audio Metronome State
let AUDIO_CTX = null;
let METRO_RODANDO = false;
let METRO_BPM = 90;
let METRO_COMPASSO = 4;
let METRO_GAP_CLICK = false;
let METRO_NEXT_NOTE_TIME = 0;
let METRO_BEAT_COUNT = 0;
let METRO_SCHEDULER_ID = null;
let WAKE_LOCK = null;

// ==================== SAFE ESCAPING ====================
function esc(str) {
  return String(str === undefined || str === null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function urlSegura(url) {
  const limpa = String(url || '').trim();
  if (!limpa) return '';
  try {
    const parsed = new URL(limpa);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.href;
    }
  } catch (e) {}
  return '';
}

function emojiInst(nome) {
  return (EMOJIS_INST[nome] ? EMOJIS_INST[nome] + ' ' : '🎶 ') + esc(nome);
}

function emojiInstPlain(nome) {
  return (EMOJIS_INST[nome] ? EMOJIS_INST[nome] + ' ' : '🎶 ') + String(nome || '');
}

function baixoAtivo() {
  return (APP_STATE && APP_STATE.instrumentos || []).some(function(i) {
    return String(i['Nome']).toLowerCase().trim() === 'baixo' && String(i['Ativo']).toLowerCase() === 'sim';
  });
}

function formatarDuracaoHoras(minutos) {
  const m = Math.round(Number(minutos) || 0);
  if (m < 60) return m + ' min';
  const h = Math.floor(m / 60);
  const rest = m % 60;
  return rest ? (h + 'h ' + rest + 'm') : (h + 'h');
}

// ==================== TEMA & MENU LATERAL (FASE 12) ====================
function ehTemaClaro() {
  return document.documentElement.getAttribute('data-theme') === 'light';
}

function aplicarEstadoTemaUI() {
  const claro = ehTemaClaro();
  const iconSol = '<circle cx="12" cy="12" r="5"></circle><line x1="12" y1="1" x2="12" y2="3"></line><line x1="12" y1="21" x2="12" y2="23"></line><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line><line x1="1" y1="12" x2="3" y2="12"></line><line x1="21" y1="12" x2="23" y2="12"></line><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line>';
  const iconLua = '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path>';
  const svgMarkup = claro ? iconLua : iconSol;
  const elIconSide = document.getElementById('themeIconSide');
  const elIconTop = document.getElementById('themeIconTop');
  if (elIconSide) elIconSide.innerHTML = svgMarkup;
  if (elIconTop) elIconTop.innerHTML = svgMarkup;
  const lblSide = document.getElementById('themeLabelSide');
  const lblTop = document.getElementById('themeLabelTop');
  if (lblSide) lblSide.textContent = claro ? 'Modo Escuro' : 'Modo Claro';
  if (lblTop) lblTop.textContent = claro ? 'Escuro' : 'Claro';
}

function alternarTema() {
  const novoClaro = !ehTemaClaro();
  if (novoClaro) {
    document.documentElement.setAttribute('data-theme', 'light');
    try { localStorage.setItem(THEME_KEY, 'light'); } catch (e) {}
  } else {
    document.documentElement.removeAttribute('data-theme');
    try { localStorage.setItem(THEME_KEY, 'dark'); } catch (e) {}
  }
  aplicarEstadoTemaUI();
  if (APP_STATE) {
    definirBpmMusica(MUSICA_BPM_ATUAL);
    renderizarTimbres();
    renderizarModulosEditor();
    renderizarEstudos();
    renderizarDashboardEvolucao();
  }
}

function restaurarEstadoSidebar() {
  try {
    const col = localStorage.getItem(SIDEBAR_KEY) === '1';
    if (col && window.innerWidth >= 900) {
      document.body.classList.add('sidebar-collapsed');
    }
  } catch (e) {}
  atualizarIconeCollapseSidebar();
}

function atualizarIconeCollapseSidebar() {
  const icon = document.getElementById('sidebarCollapseIcon');
  if (!icon) return;
  const col = document.body.classList.contains('sidebar-collapsed');
  icon.innerHTML = col
    ? '<polyline points="9 18 15 12 9 6"></polyline>'
    : '<polyline points="15 18 9 12 15 6"></polyline>';
}

function alternarSidebarDesktop() {
  if (window.innerWidth < 900) {
    fecharMenuMobile();
    return;
  }
  document.body.classList.toggle('sidebar-collapsed');
  const col = document.body.classList.contains('sidebar-collapsed');
  try { localStorage.setItem(SIDEBAR_KEY, col ? '1' : '0'); } catch (e) {}
  atualizarIconeCollapseSidebar();
}

function abrirMenuMobile() {
  document.body.classList.add('sidebar-open');
}

function fecharMenuMobile() {
  document.body.classList.remove('sidebar-open');
}

// ==================== INIT & CACHE ====================
let AUTH_INICIALIZADO_APP = false;

function iniciarApp() {
  aplicarEstadoTemaUI();
  restaurarEstadoSidebar();
  aplicarPreferenciasModulos();
  registrarServiceWorker();

  const conectarAuth = function() {
    if (AUTH_INICIALIZADO_APP || !window.CoachFirebase) return;
    AUTH_INICIALIZADO_APP = true;
    let primeiroLoadFeito = false;

    window.CoachFirebase.iniciarAuthListener(
      function() {
        if (primeiroLoadFeito) return;
        primeiroLoadFeito = true;
        if (biometriaAtivadaNoAparelho()) {
          exibirTelaBloqueioBiometrico();
          return;
        }
        ocultarTelaBloqueio();
        carregarDadosAplicativo();
      },
      function(msgErro) {
        primeiroLoadFeito = false;
        exibirTelaLogin(msgErro || '');
      }
    );
  };

  if (window.CoachFirebase) {
    conectarAuth();
  } else {
    window.addEventListener('coach-firebase-ready', conectarAuth, { once: true });
  }
}

function carregarDadosAplicativo() {
  atualizarSecaoSegurancaUI();
  const loading = document.getElementById('loadingScreen');
  if (loading) loading.style.display = 'flex';
  let usouCache = false;
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.planoSemanal) {
        APP_STATE = parsed;
        document.getElementById('filtroMesEvolucao').value = APP_STATE.mesIsoAtual || '';
        renderizarTudo(true);
        document.getElementById('loadingScreen').style.display = 'none';
        document.getElementById('view-hoje').classList.add('active');
        document.getElementById('syncDot').classList.add('active');
        usouCache = true;
      }
    }
  } catch (e) {}

  chamarApi('getInitialData')
    .then(function(dados) {
      APP_STATE = dados;
      try { localStorage.setItem(CACHE_KEY, JSON.stringify(dados)); } catch (e) {}
      document.getElementById('syncDot').classList.remove('active');
      if (!document.getElementById('filtroMesEvolucao').value) {
        document.getElementById('filtroMesEvolucao').value = APP_STATE.mesIsoAtual;
      }
      renderizarTudo(!usouCache);
      atualizarSecaoSegurancaUI();
      sincronizarFilaOfflineDiario(true);
      document.getElementById('loadingScreen').style.display = 'none';
      if (!usouCache) {
        document.getElementById('view-hoje').classList.add('active');
      }
    })
    .catch(function(erro) {
      document.getElementById('syncDot').classList.remove('active');
      if (!usouCache) {
        document.getElementById('loadingScreen').innerHTML =
          '<div class="card"><h3>Erro ao carregar</h3><p>' + esc(erro.message) + '</p></div>';
      } else {
        mostrarToast('Offline: ' + erro.message);
      }
    });
}

function salvarCacheLocal() {
  try { if (APP_STATE) localStorage.setItem(CACHE_KEY, JSON.stringify(APP_STATE)); } catch (e) {}
}

// ==================== NAVIGATION & DRAWERS ====================
function sincronizarBottomNav(viewId) {
  document.querySelectorAll('#mobileBottomNav .bottom-nav-btn').forEach(function(b) {
    b.classList.toggle('active', b.getAttribute('data-view') === viewId);
  });
}

function navegarMobile(viewId, sideBtnId) {
  const sideBtn = document.getElementById(sideBtnId);
  navegar(viewId, sideBtn);
}

function navegar(viewId, botao) {
  document.querySelectorAll('.view').forEach(function(v) { v.classList.remove('active'); });
  document.querySelectorAll('.side-btn').forEach(function(b) { b.classList.remove('active'); });
  document.getElementById(viewId).classList.add('active');
  if (botao) {
    botao.classList.add('active');
    const ttl = botao.getAttribute('data-title');
    if (ttl) document.getElementById('topbarTitle').textContent = ttl;
  }
  sincronizarBottomNav(viewId);
  fecharMenuMobile();
  if (viewId === 'view-evolucao') {
    renderizarDashboardEvolucao();
    renderizarTimelineAudios();
  }
  if (viewId === 'view-estudos') renderizarEstudos();
  if (viewId === 'view-repertorio') renderizarRepertorio();
  if (viewId === 'view-gestao') atualizarSecaoSegurancaUI();
  if (viewId !== 'view-ferramentas' && TUNER_ATIVO) pararAfinadorVocal();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function abrirSubFerramenta(subId, botao) {
  document.querySelectorAll('#view-ferramentas .subview').forEach(function(s) { s.classList.remove('active'); });
  botao.parentElement.querySelectorAll('.seg-btn').forEach(function(b) { b.classList.remove('active'); });
  document.getElementById(subId).classList.add('active');
  botao.classList.add('active');
}

function alternarDrawer(drawerId, btn, txtAbrir, txtFechar) {
  const el = document.getElementById(drawerId);
  const abriu = !el.classList.contains('open');
  el.classList.toggle('open', abriu);
  if (btn) btn.textContent = abriu ? txtFechar : txtAbrir;
}

function abrirDrawerDiario() {
  const el = document.getElementById('drawerDiario');
  const btn = document.getElementById('btnToggleDiarioDrawer');
  el.classList.add('open');
  btn.textContent = 'Fechar';
  if (!document.getElementById('regData').value) {
    document.getElementById('regData').value = APP_STATE.dataIso;
  }
  if (typeof atualizarPerguntasDiario === 'function') atualizarPerguntasDiario();
  document.getElementById('cardDiarioForm').scrollIntoView({ behavior: 'smooth' });
}

function alternarDetalhesDiario() {
  const box = document.getElementById('diarioDetalhesExtras');
  const btn = document.getElementById('btnMaisDetalhesDiario');
  const visivel = box.style.display !== 'none';
  box.style.display = visivel ? 'none' : 'block';
  btn.textContent = visivel ? '+ Campos opcionais' : '- Ocultar opcionais';
}

function iniciarSessaoHoje() {
  const el = document.getElementById('painelPraticaAtiva');
  if (el) el.scrollIntoView({ behavior: 'smooth' });
}

function renderizarHomeStudio() {
  const hoje = new Date();
  const elSaud = document.getElementById('homeSaudacao');
  if (elSaud) {
    const hora = hoje.getHours();
    const saud = hora < 12 ? 'Bom dia, Julio!' : (hora < 18 ? 'Boa tarde, Julio!' : 'Boa noite, Julio!');
    elSaud.textContent = saud;
  }

  renderizarHomeRepertorio();
}

function renderizarHomeRepertorio() {
  const box = document.getElementById('homeRepertorioBox');
  if (!box || !APP_STATE) return;

  const setlists = (typeof obterSetlistsSalvos === 'function') ? obterSetlistsSalvos().slice(0, 2) : [];
  const musicasAtivas = (APP_STATE.repertorio || []).filter(function(m) {
    const cols = ['Status Guitarra', 'Status Violão', 'Status Piano', 'Status Bateria', 'Status Voz', 'Status Baixo'];
    return cols.some(function(c) {
      const v = m[c] || '';
      return v === 'Em estudo' || v === 'Quase lá';
    });
  }).slice(0, 4);

  if (!setlists.length && !musicasAtivas.length) {
    box.style.display = 'none';
    box.innerHTML = '';
    return;
  }

  box.style.display = 'block';
  let html = '<div class="card">' +
    '<div class="row-between" style="margin-bottom:8px;">' +
      '<div>' +
        '<div class="label" style="margin-bottom:2px;">Repertório em Andamento</div>' +
        '<p style="font-size:12.5px;">Acesso rápido aos seus setlists e músicas em ensaio.</p>' +
      '</div>' +
      '<button type="button" class="btn btn-xs" onclick="navegar(\'view-repertorio\', document.getElementById(\'navBtnRepertorio\'))">Ver tudo</button>' +
    '</div>' +
    '<div class="home-repertorio-grid">';

  setlists.forEach(function(sl) {
    const qtd = (sl.ids || []).length;
    html += '<div class="home-rep-row">' +
      '<div style="min-width:0;flex:1;">' +
        '<strong style="font-size:14px;">📋 ' + esc(sl.nome) + '</strong>' +
        '<div style="font-size:12px;color:var(--muted);">Setlist salvo • ' + qtd + (qtd === 1 ? ' música' : ' músicas') + '</div>' +
      '</div>' +
      '<div class="row-wrap">' +
        '<button type="button" class="btn btn-xs" onclick="abrirFolhaSetlist(\'' + esc(sl.id) + '\')">Folha</button>' +
        '<button type="button" class="btn btn-primary btn-xs" onclick="iniciarSetlistSalvo(\'' + esc(sl.id) + '\')">▶ Ensaio</button>' +
      '</div>' +
    '</div>';
  });

  musicasAtivas.forEach(function(m) {
    const id = m['ID Música'];
    const prog = typeof lerProgressoMemorizacao === 'function' ? lerProgressoMemorizacao(id) : null;
    const badge = (prog && typeof calcularNivelMemorizacao === 'function') ? calcularNivelMemorizacao(prog) : null;
    html += '<div class="home-rep-row">' +
      '<div style="min-width:0;flex:1;">' +
        '<strong style="font-size:14px;">' + esc(m['Título']) + '</strong>' +
        '<div style="font-size:12px;color:var(--muted);">' + esc([m['Artista'], m['Tom Prática'] || m['Tonalidade']].filter(Boolean).join(' • ')) +
          (badge && badge.nivel > 0 ? ' • ' + esc(badge.rotulo) : '') +
        '</div>' +
      '</div>' +
      '<div class="row-wrap">' +
        '<button type="button" class="btn btn-xs" onclick="abrirModalCifra(\'' + esc(id) + '\')">📄 Cifra</button>' +
        '<button type="button" class="btn btn-primary btn-xs" onclick="abrirTelaTreinoMusica(\'' + esc(id) + '\')">🧠 Treinar</button>' +
      '</div>' +
    '</div>';
  });

  html += '</div></div>';
  box.innerHTML = html;
}

// ==================== MAIN RENDER ====================
function renderizarTudo(resetarTimerInicial) {
  document.getElementById('headerDate').textContent = APP_STATE.diaAtual + ', ' + APP_STATE.dataFormatada;
  document.getElementById('sideCountRep').textContent = String((APP_STATE.repertorio || []).length);
  document.getElementById('sideCountEst').textContent = String((APP_STATE.biblioteca || []).length);

  BLOCOS_MIN[1] = Number(APP_STATE.configuracoes['BLOCO_1_MIN']) || 5;
  BLOCOS_MIN[2] = Number(APP_STATE.configuracoes['BLOCO_2_MIN']) || 15;
  BLOCOS_MIN[3] = Number(APP_STATE.configuracoes['BLOCO_3_MIN']) || 10;

  PLANO_HOJE = (APP_STATE.planoSemanal || []).find(function(item) {
    return item['Dia da Semana'] === APP_STATE.diaAtual;
  });

  if (document.getElementById('regData') && !document.getElementById('regData').value) {
    document.getElementById('regData').value = APP_STATE.dataIso;
  }
  if (document.getElementById('audData') && !document.getElementById('audData').value) {
    document.getElementById('audData').value = APP_STATE.dataIso;
  }

  renderizarHomeStudio();
  renderizarBolinhasCompasso();
  renderizarRevisaoEspacada();
  if (typeof renderizarManutencaoMemoria === 'function') renderizarManutencaoMemoria();
  popularSeletorInstrumentos();
  popularSelectsGerais();
  if (typeof atualizarPerguntasDiario === 'function') atualizarPerguntasDiario();
  definirBpmMusica(MUSICA_BPM_ATUAL);
  atualizarStatusGeminiUI();
  renderizarDiarioRecente();
  renderizarDashboardEvolucao();
  renderizarTimelineAudios();
  renderizarEstudos();
  atualizarOpcoesPedais(TIMBRE_MODULOS_ATUAIS.length === 0);
  renderizarTimbres();
  atualizarFiltrosRepertorio();
  renderizarRepertorio();
  preencherGestao();
}

function formatarDataBr(texto) {
  if (!texto) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(texto)) {
    const p = texto.split('-');
    return p[2] + '/' + p[1] + '/' + p[0];
  }
  return texto;
}

function obterListaInstrumentosAtivos(incluirExtras) {
  const ativos = (APP_STATE.instrumentos || [])
    .filter(function(i) { return String(i['Ativo']).toLowerCase() === 'sim'; })
    .map(function(i) { return i['Nome']; });
  if (!incluirExtras) return ativos;
  const extras = ['Teoria Musical', 'GarageBand', 'Escuta Ativa'];
  return ativos.concat(extras.filter(function(e) { return ativos.indexOf(e) === -1; }));
}

function popularSeletorInstrumentos() {
  const select = document.getElementById('regInstrumento');
  const atual = select.value;
  const listaFinal = obterListaInstrumentosAtivos(true);
  select.innerHTML = listaFinal.map(function(nome) {
    return '<option value="' + esc(nome) + '">' + emojiInst(nome) + '</option>';
  }).join('');
  if (atual && listaFinal.indexOf(atual) !== -1) {
    select.value = atual;
  } else if (PLANO_HOJE && listaFinal.indexOf(PLANO_HOJE['Instrumento Principal']) !== -1) {
    select.value = PLANO_HOJE['Instrumento Principal'];
  }

  const fDiario = document.getElementById('filtroDiarioInst');
  const fAtual = fDiario.value || 'Todos';
  fDiario.innerHTML = '<option value="Todos">Todos</option>' + listaFinal.map(function(nome) {
    return '<option value="' + esc(nome) + '">' + emojiInst(nome) + '</option>';
  }).join('');
  fDiario.value = fAtual;
}

function popularSelectsGerais() {
  const ativos = obterListaInstrumentosAtivos(false);
  const comExtras = obterListaInstrumentosAtivos(true);
  const frentesEstudo = ativos.concat(['Teoria Musical']);

  document.getElementById('aulaInst').innerHTML = frentesEstudo.map(function(nome) {
    return '<option value="' + esc(nome) + '">' + emojiInst(nome) + '</option>';
  }).join('');

  document.getElementById('impInstrumento').innerHTML =
    '<option value="Aleatório">🎲 Aleatório</option>' +
    ativos.map(function(nome) { return '<option value="' + esc(nome) + '">' + emojiInst(nome) + '</option>'; }).join('');

  document.getElementById('timInst').innerHTML = comExtras.map(function(nome) {
    return '<option value="' + esc(nome) + '">' + emojiInst(nome) + '</option>';
  }).join('');

  const filtroTimAtual = document.getElementById('filtroTimbreInst').value || 'Todos';
  document.getElementById('filtroTimbreInst').innerHTML = '<option value="Todos">Todos</option>' + comExtras.map(function(nome) {
    return '<option value="' + esc(nome) + '">' + emojiInst(nome) + '</option>';
  }).join('');
  document.getElementById('filtroTimbreInst').value = filtroTimAtual;

  document.getElementById('coachInst').innerHTML = frentesEstudo.map(function(nome) {
    return '<option value="' + esc(nome) + '">' + emojiInst(nome) + '</option>';
  }).join('');

  const optsTomHtml = '<option value="">Selecione...</option>' +
    TONALIDADES_LISTA.map(function(t) { return '<option value="' + esc(t) + '">' + esc(t) + '</option>'; }).join('');
  document.getElementById('musTom').innerHTML = optsTomHtml;
  document.getElementById('musTomPratica').innerHTML = '<option value="">Mesmo da original</option>' +
    TONALIDADES_LISTA.map(function(t) { return '<option value="' + esc(t) + '">' + esc(t) + '</option>'; }).join('');
  popularSeletoresVocalize();

  document.getElementById('musEstilo').innerHTML = ESTILOS_MUSICAIS.map(function(e) {
    return '<option value="' + esc(e) + '">' + esc(e) + '</option>';
  }).join('');

  popularSelectListasRepertorio();

  document.getElementById('audInstChecks').innerHTML = ativos.map(function(nome) {
    return '<label class="check-item"><input type="checkbox" class="aud-inst-check" value="' + esc(nome) + '"><span>' + emojiInst(nome) + '</span></label>';
  }).join('');
}

function popularSelectListasRepertorio() {
  const listas = LISTAS_REPERTORIO_PADRAO.slice();
  (APP_STATE.repertorio || []).forEach(function(m) {
    const l = String(m['Lista Repertório'] || '').trim();
    if (l && listas.indexOf(l) === -1) listas.push(l);
  });
  const sel = document.getElementById('musLista');
  const val = sel.value;
  sel.innerHTML = listas.map(function(l) {
    return '<option value="' + esc(l) + '">' + esc(l) + '</option>';
  }).join('') + '<option value="__NOVA__">+ Nova lista...</option>';
  if (val && val !== '__NOVA__' && listas.indexOf(val) !== -1) sel.value = val;
}

function verificarListaPersonalizada() {
  const sel = document.getElementById('musLista').value;
  document.getElementById('boxNovaListaRep').style.display = sel === '__NOVA__' ? 'block' : 'none';
}

// ==================== REVISAO PROGRAMADA ====================
function renderizarRevisaoEspacada() {
  const box = document.getElementById('revisaoEspacadaBox');
  const hojeMs = new Date(APP_STATE.dataIso + 'T12:00:00').getTime();
  const catorzeDiasMs = 14 * 24 * 60 * 60 * 1000;

  const candidatas = (APP_STATE.biblioteca || []).filter(function(a) {
    if (String(a['Concluído']).toLowerCase() !== 'sim') return false;
    const dt = String(a['Data de Conclusão'] || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dt)) return false;
    const diff = hojeMs - new Date(dt + 'T12:00:00').getTime();
    return diff >= catorzeDiasMs;
  }).sort(function(a, b) {
    return String(a['Data de Conclusão']).localeCompare(String(b['Data de Conclusão']));
  });

  if (!candidatas.length) {
    box.style.display = 'none';
    box.innerHTML = '';
    return;
  }

  const alvo = candidatas[0];
  const dias = Math.floor((hojeMs - new Date(alvo['Data de Conclusão'] + 'T12:00:00').getTime()) / (24 * 60 * 60 * 1000));
  box.style.display = 'block';
  box.innerHTML =
    '<div class="review-banner">' +
      '<div class="row-between">' +
        '<span class="pill pill-accent">Revisão Programada</span>' +
        '<span style="font-size:12px;color:var(--muted);">Concluída há ' + dias + ' dias</span>' +
      '</div>' +
      '<p style="color:var(--text);"><strong>' + esc(alvo['Título']) + '</strong> (' + emojiInst(alvo['Instrumento']) + ') atingiu o intervalo de revisão.</p>' +
      '<div><button type="button" class="btn btn-sm" data-open-lesson="' + esc(alvo['ID Aula']) + '" data-open-inst="' + esc(alvo['Instrumento']) + '" data-open-lvl="' + esc(alvo['Nível']) + '" onclick="irParaAulaRevisao(this)">Abrir aula</button></div>' +
    '</div>';
}

function irParaAulaRevisao(btn) {
  ESTUDO_INST_ATUAL = btn.getAttribute('data-open-inst');
  ESTUDO_NIVEL_ATUAL = btn.getAttribute('data-open-lvl');
  AULA_ABERTA_ID = btn.getAttribute('data-open-lesson');
  selecionarNivelEstudo(ESTUDO_NIVEL_ATUAL);
  navegar('view-estudos', document.getElementById('navBtnEstudos'));
}

// ==================== WEB AUDIO ENGINE & SYNTH ====================
function garantirAudioCtx() {
  if (!AUDIO_CTX) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    AUDIO_CTX = new Ctx();
  }
  if (AUDIO_CTX.state === 'suspended') AUDIO_CTX.resume();
}

function midiParaFreq(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function criarBufferRuido(ctx, durSeg) {
  const tam = Math.max(1, Math.floor(ctx.sampleRate * durSeg));
  const buf = ctx.createBuffer(1, tam, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < tam; i++) data[i] = Math.random() * 2 - 1;
  return buf;
}

function tocarPercussaoSynth(peca, startTime, acento, graceCount) {
  garantirAudioCtx();
  const ctx = AUDIO_CTX;
  const t0 = startTime || ctx.currentTime;
  const ganhoBase = acento ? 0.34 : 0.2;

  if (graceCount && graceCount > 0) {
    for (let g = 0; g < graceCount; g++) {
      const tg = Math.max(ctx.currentTime, t0 - (graceCount - g) * 0.032);
      tocarPercussaoSynth(peca, tg, false, 0);
    }
  }

  if (peca === 'kick') {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(148, t0);
    osc.frequency.exponentialRampToValueAtTime(42, t0 + 0.13);
    g.gain.setValueAtTime(ganhoBase * 1.3, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.18);
    osc.connect(g); g.connect(ctx.destination);
    osc.start(t0); osc.stop(t0 + 0.19);
    return;
  }

  if (peca === 'hihat') {
    const src = ctx.createBufferSource();
    src.buffer = criarBufferRuido(ctx, 0.08);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(7500, t0);
    const g = ctx.createGain();
    g.gain.setValueAtTime(ganhoBase * 0.65, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.065);
    src.connect(hp); hp.connect(g); g.connect(ctx.destination);
    src.start(t0); src.stop(t0 + 0.08);
    return;
  }

  // Caixa (snare) — corpo tonal + esteira filtrada
  const noise = ctx.createBufferSource();
  noise.buffer = criarBufferRuido(ctx, 0.18);
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.setValueAtTime(acento ? 2400 : 1850, t0);
  bp.Q.setValueAtTime(0.9, t0);
  const ng = ctx.createGain();
  ng.gain.setValueAtTime(ganhoBase * 0.9, t0);
  ng.gain.exponentialRampToValueAtTime(0.001, t0 + (acento ? 0.16 : 0.11));
  noise.connect(bp); bp.connect(ng); ng.connect(ctx.destination);
  noise.start(t0); noise.stop(t0 + 0.17);

  const body = ctx.createOscillator();
  const bg = ctx.createGain();
  body.type = 'triangle';
  body.frequency.setValueAtTime(acento ? 210 : 185, t0);
  body.frequency.exponentialRampToValueAtTime(125, t0 + 0.08);
  bg.gain.setValueAtTime(ganhoBase * 0.7, t0);
  bg.gain.exponentialRampToValueAtTime(0.001, t0 + 0.09);
  body.connect(bg); bg.connect(ctx.destination);
  body.start(t0); body.stop(t0 + 0.1);
}

function tocarNotaSynth(midi, startTime, duration, volume, instrumento, destNode) {
  garantirAudioCtx();
  const ctx = AUDIO_CTX;
  const t0 = startTime || ctx.currentTime;
  const dur = duration || 0.45;
  const vol = volume || 0.2;
  const inst = String(instrumento || 'Piano').toLowerCase();
  const freq = midiParaFreq(midi);

  if (inst.indexOf('bateria') !== -1) {
    tocarPercussaoSynth('snare', t0, true, 0);
    return;
  }

  const master = ctx.createGain();
  master.connect(destNode || ctx.destination);

  if (inst.indexOf('baixo') !== -1) {
    const f = midiParaFreq(midi - 12);
    const osc = ctx.createOscillator();
    const sub = ctx.createOscillator();
    const lp = ctx.createBiquadFilter();
    osc.type = 'triangle'; sub.type = 'sine';
    osc.frequency.setValueAtTime(f, t0);
    sub.frequency.setValueAtTime(f * 0.5, t0);
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(520, t0);
    lp.frequency.exponentialRampToValueAtTime(180, t0 + dur);
    master.gain.setValueAtTime(0.001, t0);
    master.gain.linearRampToValueAtTime(vol * 1.25, t0 + 0.012);
    master.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);
    osc.connect(lp); sub.connect(lp); lp.connect(master);
    osc.start(t0); sub.start(t0);
    osc.stop(t0 + dur + 0.03); sub.stop(t0 + dur + 0.03);
    return;
  }

  if (inst.indexOf('guitarra') !== -1) {
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const lp = ctx.createBiquadFilter();
    osc1.type = 'sawtooth'; osc2.type = 'triangle';
    osc1.frequency.setValueAtTime(freq, t0);
    osc2.frequency.setValueAtTime(freq * 1.003, t0);
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(Math.min(4800, freq * 7), t0);
    lp.frequency.exponentialRampToValueAtTime(Math.max(480, freq * 1.8), t0 + dur);
    lp.Q.setValueAtTime(1.8, t0);
    master.gain.setValueAtTime(0.001, t0);
    master.gain.linearRampToValueAtTime(vol * 0.85, t0 + 0.008);
    master.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);
    osc1.connect(lp); osc2.connect(lp); lp.connect(master);
    osc1.start(t0); osc2.start(t0);
    osc1.stop(t0 + dur + 0.03); osc2.stop(t0 + dur + 0.03);
    return;
  }

  if (inst.indexOf('violão') !== -1 || inst.indexOf('violao') !== -1 || inst.indexOf('ukulele') !== -1) {
    const ehUke = inst.indexOf('ukulele') !== -1;
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const lp = ctx.createBiquadFilter();
    osc1.type = 'triangle'; osc2.type = 'sine';
    osc1.frequency.setValueAtTime(freq, t0);
    osc2.frequency.setValueAtTime(freq * 2, t0);
    const g2 = ctx.createGain();
    g2.gain.setValueAtTime(ehUke ? 0.35 : 0.22, t0);
    g2.gain.exponentialRampToValueAtTime(0.01, t0 + dur * 0.55);
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(ehUke ? 3600 : 2800, t0);
    lp.frequency.exponentialRampToValueAtTime(ehUke ? 900 : 620, t0 + dur);
    // Ataque de palheta/dedilhado
    const pluck = ctx.createBufferSource();
    pluck.buffer = criarBufferRuido(ctx, 0.025);
    const pg = ctx.createGain();
    pg.gain.setValueAtTime(vol * 0.28, t0);
    pg.gain.exponentialRampToValueAtTime(0.001, t0 + 0.02);
    pluck.connect(lp);
    master.gain.setValueAtTime(0.001, t0);
    master.gain.linearRampToValueAtTime(vol * 1.05, t0 + 0.007);
    master.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);
    osc1.connect(lp); osc2.connect(g2); g2.connect(lp); lp.connect(master);
    pluck.start(t0); osc1.start(t0); osc2.start(t0);
    pluck.stop(t0 + 0.025); osc1.stop(t0 + dur + 0.03); osc2.stop(t0 + dur + 0.03);
    return;
  }

  if (inst.indexOf('kalimba') !== -1) {
    const osc = ctx.createOscillator();
    const bell = ctx.createOscillator();
    const bg = ctx.createGain();
    osc.type = 'sine'; bell.type = 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    bell.frequency.setValueAtTime(freq * 2.756, t0);
    bg.gain.setValueAtTime(0.18, t0);
    bg.gain.exponentialRampToValueAtTime(0.001, t0 + 0.09);
    master.gain.setValueAtTime(0.001, t0);
    master.gain.linearRampToValueAtTime(vol * 1.1, t0 + 0.005);
    master.gain.exponentialRampToValueAtTime(0.0008, t0 + dur * 1.2);
    osc.connect(master); bell.connect(bg); bg.connect(master);
    osc.start(t0); bell.start(t0);
    osc.stop(t0 + dur * 1.25); bell.stop(t0 + 0.11);
    return;
  }

  if (inst.indexOf('voz') !== -1) {
    const osc = ctx.createOscillator();
    const vib = ctx.createOscillator();
    const vibG = ctx.createGain();
    const bp = ctx.createBiquadFilter();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, t0);
    vib.frequency.setValueAtTime(5.4, t0);
    vibG.gain.setValueAtTime(3.2, t0);
    vib.connect(vibG); vibG.connect(osc.frequency);
    bp.type = 'lowpass';
    bp.frequency.setValueAtTime(1400, t0);
    master.gain.setValueAtTime(0.001, t0);
    master.gain.linearRampToValueAtTime(vol * 0.7, t0 + 0.06);
    master.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);
    osc.connect(bp); bp.connect(master);
    osc.start(t0); vib.start(t0);
    osc.stop(t0 + dur + 0.03); vib.stop(t0 + dur + 0.03);
    return;
  }

  // Piano acústico/elétrico (padrão) — harmônicos com ataque de martelo
  const osc1 = ctx.createOscillator();
  const osc2 = ctx.createOscillator();
  const osc3 = ctx.createOscillator();
  const g2 = ctx.createGain();
  const g3 = ctx.createGain();
  osc1.type = 'triangle'; osc2.type = 'sine'; osc3.type = 'sine';
  osc1.frequency.setValueAtTime(freq, t0);
  osc2.frequency.setValueAtTime(freq * 2, t0);
  osc3.frequency.setValueAtTime(freq * 3, t0);
  g2.gain.setValueAtTime(0.24, t0);
  g2.gain.exponentialRampToValueAtTime(0.02, t0 + dur * 0.7);
  g3.gain.setValueAtTime(0.09, t0);
  g3.gain.exponentialRampToValueAtTime(0.005, t0 + dur * 0.4);
  master.gain.setValueAtTime(0.001, t0);
  master.gain.linearRampToValueAtTime(vol * 1.1, t0 + 0.01);
  master.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);
  osc1.connect(master);
  osc2.connect(g2); g2.connect(master);
  osc3.connect(g3); g3.connect(master);
  osc1.start(t0); osc2.start(t0); osc3.start(t0);
  osc1.stop(t0 + dur + 0.03); osc2.stop(t0 + dur + 0.03); osc3.stop(t0 + dur + 0.03);
}

let LESSON_PLAY_TIMERS = [];

let LESSON_AUDIO_BUS = null;
let LESSON_PLAYING_ID = '';
let STUDY_FS_METRO_ID = null;
let STUDY_FS_METRO_BEAT = 0;

function resetarAudioBusAula(criarNovo) {
  if (LESSON_AUDIO_BUS) {
    try {
      LESSON_AUDIO_BUS.gain.cancelScheduledValues(AUDIO_CTX ? AUDIO_CTX.currentTime : 0);
      LESSON_AUDIO_BUS.gain.setValueAtTime(0, AUDIO_CTX ? AUDIO_CTX.currentTime : 0);
      LESSON_AUDIO_BUS.disconnect();
    } catch (e) {}
    LESSON_AUDIO_BUS = null;
  }
  if (criarNovo) {
    garantirAudioCtx();
    LESSON_AUDIO_BUS = AUDIO_CTX.createGain();
    LESSON_AUDIO_BUS.gain.setValueAtTime(1, AUDIO_CTX.currentTime);
    LESSON_AUDIO_BUS.connect(AUDIO_CTX.destination);
  }
  return LESSON_AUDIO_BUS;
}

function atualizarBotoesPlayAula(idAula, tocando) {
  const btnFs = document.getElementById('btnStudyFsPlay');
  if (btnFs && (!idAula || STUDY_FS_ID === idAula)) {
    btnFs.textContent = tocando ? '⏹ Parar' : '▶ Tocar';
  }
  document.querySelectorAll('.btn-ouvir-aula').forEach(function(b) {
    const bid = b.getAttribute('data-aula-btn');
    const ativo = Boolean(tocando && idAula && bid === idAula);
    b.textContent = ativo ? '⏹ Parar' : '🔊 Ouvir';
  });
}

function limparDestaquesAula(idAula) {
  LESSON_PLAY_TIMERS.forEach(function(t) { clearTimeout(t); });
  LESSON_PLAY_TIMERS = [];
  resetarAudioBusAula(false);
  LESSON_PLAYING_ID = '';
  STUDY_FS_PLAYING = false;
  atualizarBotoesPlayAula(idAula || STUDY_FS_ID || '', false);
  const escopos = [];
  if (idAula) {
    document.querySelectorAll('[data-aula-id="' + idAula + '"]').forEach(function(b) { escopos.push(b); });
  } else {
    escopos.push(document);
  }
  escopos.forEach(function(box) {
    box.querySelectorAll('.svg-note-playing').forEach(function(el) {
      el.classList.remove('svg-note-playing');
    });
  });
}

function acenderNotasAula(idAula, stepIdx, midiExactList, midiPc, durMs) {
  const escopos = document.querySelectorAll('[data-aula-id="' + idAula + '"]');
  if (!escopos.length) return;
  const alvos = [];
  const exactArr = Array.isArray(midiExactList)
    ? midiExactList
    : (midiExactList !== null && midiExactList !== undefined ? [midiExactList] : []);

  escopos.forEach(function(box) {
    if (stepIdx !== null && stepIdx !== undefined) {
      box.querySelectorAll('[data-step-idx="' + stepIdx + '"]').forEach(function(el) { alvos.push(el); });
    }
    if (exactArr.length) {
      // Isola ESTRITAMENTE a(s) corda(s)/casa(s) ou tecla(s) exata(s) sendo tocada(s) — nunca acende outra corda!
      exactArr.forEach(function(exKey) {
        box.querySelectorAll('[data-midi-exact="' + exKey + '"]').forEach(function(el) { alvos.push(el); });
      });
    } else if (midiPc !== null && midiPc !== undefined) {
      box.querySelectorAll('[data-midi-pc="' + midiPc + '"]').forEach(function(el) { alvos.push(el); });
    }
  });
  alvos.forEach(function(el) { el.classList.add('svg-note-playing'); });
  const offTimer = setTimeout(function() {
    alvos.forEach(function(el) { el.classList.remove('svg-note-playing'); });
  }, durMs || 260);
  LESSON_PLAY_TIMERS.push(offTimer);
}

function tocarNotaBendSynth(midiFrom, semitons, startTime, duration, volume, instrumento, destNode) {
  try {
    garantirAudioCtx();
    const now = startTime || AUDIO_CTX.currentTime;
    const dur = Math.max(0.25, duration || 0.55);
    const f1 = 440 * Math.pow(2, (midiFrom - 69) / 12);
    const f2 = 440 * Math.pow(2, (midiFrom + (semitons || 2) - 69) / 12);
    const osc = AUDIO_CTX.createOscillator();
    const gain = AUDIO_CTX.createGain();
    const filter = AUDIO_CTX.createBiquadFilter();
    osc.type = 'sawtooth';
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2400, now);
    osc.frequency.setValueAtTime(f1, now);
    osc.frequency.linearRampToValueAtTime(f2, now + Math.min(0.22, dur * 0.55));
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(volume || 0.18, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(destNode || AUDIO_CTX.destination);
    osc.start(now);
    osc.stop(now + dur + 0.04);
  } catch (e) {}
}

function tocarNotaAbafadaSynth(startTime, volume, destNode) {
  try {
    garantirAudioCtx();
    const now = startTime || AUDIO_CTX.currentTime;
    const buf = AUDIO_CTX.createBuffer(1, Math.floor(AUDIO_CTX.sampleRate * 0.06), AUDIO_CTX.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (data.length * 0.25));
    const src = AUDIO_CTX.createBufferSource();
    src.buffer = buf;
    const filter = AUDIO_CTX.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(900, now);
    const gain = AUDIO_CTX.createGain();
    gain.gain.setValueAtTime(volume || 0.22, now);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(destNode || AUDIO_CTX.destination);
    src.start(now);
  } catch (e) {}
}

function clicarNotaExercicioSvg(el, midiSpec, instrumento, tech, drumType) {
  garantirAudioCtx();
  const now = AUDIO_CTX.currentTime + 0.01;
  if (drumType) {
    const isAcc = tech === 'accent';
    const grace = tech === 'flam' ? 1 : (tech === 'drag' ? 2 : 0);
    tocarPercussaoSynth(drumType, now, isAcc, grace);
  } else if (tech === 'X') {
    tocarNotaAbafadaSynth(now, 0.22);
  } else if (typeof midiSpec === 'string' && midiSpec.indexOf(',') !== -1) {
    midiSpec.split(',').forEach(function(mStr, i) {
      const m = Number(mStr);
      if (m > 0) tocarNotaSynth(m, now + i * 0.025, 0.75, 0.16, instrumento || 'Guitarra');
    });
  } else {
    const m = Number(midiSpec);
    if (m > 0) {
      if (tech === 'b½') tocarNotaBendSynth(m, 1, now, 0.6, 0.2, instrumento || 'Guitarra');
      else if (tech === 'b1') tocarNotaBendSynth(m, 2, now, 0.65, 0.2, instrumento || 'Guitarra');
      else tocarNotaSynth(m, now, 0.6, (tech === 'H' || tech === 'P') ? 0.16 : 0.22, instrumento || 'Guitarra');
    }
  }
  if (el) {
    el.classList.add('svg-note-playing');
    setTimeout(function() { el.classList.remove('svg-note-playing'); }, 280);
  }
}

let STUDY_FS_ID = '';
let STUDY_FS_PLAYING = false;
let STUDY_FS_LOOP = false;
let STUDY_FS_BPM = 80;
const PADRAO_POR_AULA = {};
const DESENHO_POR_AULA = {};

function pararMetroEstudoFs() {
  if (STUDY_FS_METRO_ID) {
    clearInterval(STUDY_FS_METRO_ID);
    STUDY_FS_METRO_ID = null;
  }
  STUDY_FS_METRO_BEAT = 0;
  const btn = document.getElementById('btnStudyFsMetro');
  if (btn) {
    btn.textContent = '🥁 Metrônomo: Off';
    btn.classList.remove('btn-primary');
  }
  document.querySelectorAll('#studyFsMetroDots .study-metro-dot').forEach(function(d) {
    d.classList.remove('active', 'accent');
  });
}

function dispararTickMetroEstudoFs() {
  try {
    garantirAudioCtx();
    const now = AUDIO_CTX.currentTime + 0.01;
    const isAcc = STUDY_FS_METRO_BEAT === 0;
    const osc = AUDIO_CTX.createOscillator();
    const g = AUDIO_CTX.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(isAcc ? 1280 : 880, now);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(isAcc ? 0.26 : 0.16, now + 0.004);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    osc.connect(g);
    g.connect(AUDIO_CTX.destination);
    osc.start(now);
    osc.stop(now + 0.06);
  } catch (e) {}

  const dots = document.querySelectorAll('#studyFsMetroDots .study-metro-dot');
  dots.forEach(function(d, idx) {
    d.classList.toggle('active', idx === STUDY_FS_METRO_BEAT);
    d.classList.toggle('accent', idx === 0 && STUDY_FS_METRO_BEAT === 0);
  });
  STUDY_FS_METRO_BEAT = (STUDY_FS_METRO_BEAT + 1) % 4;
}

function alternarMetroEstudoFs() {
  if (STUDY_FS_METRO_ID) {
    pararMetroEstudoFs();
    return;
  }
  const btn = document.getElementById('btnStudyFsMetro');
  if (btn) {
    btn.textContent = '🥁 Metrônomo: On';
    btn.classList.add('btn-primary');
  }
  STUDY_FS_METRO_BEAT = 0;
  dispararTickMetroEstudoFs();
  const intervalMs = Math.max(250, Math.round((60 / Math.max(40, STUDY_FS_BPM)) * 1000));
  STUDY_FS_METRO_ID = setInterval(dispararTickMetroEstudoFs, intervalMs);
}

function pararExercicioAula(idAula) {
  limparDestaquesAula(idAula || LESSON_PLAYING_ID || STUDY_FS_ID || '');
}

function alternarOuvirAulaInline(idAula) {
  if (LESSON_PLAYING_ID === idAula) {
    pararExercicioAula(idAula);
    return;
  }
  ouvirDiagramaAula(idAula);
}

function ouvirDiagramaAula(idAula, opts) {
  const aula = (APP_STATE.biblioteca || []).find(function(a) { return a['ID Aula'] === idAula; });
  if (!aula) return;
  const cfg = resolverConfigExercicioAula(aula);
  if (!cfg) return;

  limparDestaquesAula();
  const bus = resetarAudioBusAula(true);

  const opcoes = opts || {};
  const instrumento = aula['Instrumento'] || 'Piano';
  const bpmBase = opcoes.bpm || Number(aula['BPM Sugerido']) || 80;
  const bpm = Math.max(40, Math.min(220, bpmBase));
  LESSON_PLAYING_ID = idAula;
  STUDY_FS_PLAYING = true;
  atualizarBotoesPlayAula(idAula, true);

  // Partitura rítmica de Bateria (disparo passo a passo para parada instantânea)
  if (cfg.tipo === 'Partitura Bateria' && Array.isArray(cfg.steps)) {
    const stepMs = Math.round(((60 / bpm) / 2) * 1000);
    const accents = Array.isArray(cfg.accents) ? cfg.accents : [];
    cfg.steps.forEach(function(step, idx) {
      const tId = setTimeout(function() {
        if (LESSON_PLAYING_ID !== idAula) return;
        const s = String(step);
        const graceCount = s.startsWith('ll') || s.startsWith('rr') ? 2 : (s.startsWith('l') || s.startsWith('r') ? 1 : 0);
        const isAcc = accents.indexOf(idx) !== -1;
        tocarPercussaoSynth('snare', AUDIO_CTX.currentTime + 0.01, isAcc, graceCount);
        acenderNotasAula(idAula, idx, null, null, Math.max(120, Math.round(stepMs * 0.82)));
      }, idx * stepMs);
      LESSON_PLAY_TIMERS.push(tId);
    });
    const totalMsBat = cfg.steps.length * stepMs + 100;
    LESSON_PLAY_TIMERS.push(setTimeout(function() {
      if (LESSON_PLAYING_ID !== idAula) return;
      if (opcoes.loop && STUDY_FS_LOOP && STUDY_FS_ID === idAula) {
        ouvirDiagramaAula(idAula, opcoes);
      } else {
        limparDestaquesAula(idAula);
      }
    }, totalMsBat));
    return;
  }

  const rootAtual = TONALIDADE_POR_AULA[idAula] || cfg.defaultRoot || 'A';
  const padrao = PADRAO_POR_AULA[idAula] || 'asc_desc';
  const ex = construirExercicioMusical(aula, cfg, rootAtual, padrao);
  if (!ex || !ex.steps || !ex.steps.length) {
    limparDestaquesAula(idAula);
    return;
  }

  const div = ex.subdiv || 2;
  const stepSec = (60 / bpm) / div;
  const stepMs = Math.max(95, Math.round(stepSec * 1000));
  const durNota = Math.max(0.18, stepSec * 1.12);

  ex.steps.forEach(function(st, idx) {
    const tId = setTimeout(function() {
      if (LESSON_PLAYING_ID !== idAula || !LESSON_AUDIO_BUS) return;
      const tPlay = AUDIO_CTX.currentTime + 0.01;
      if (st.dead) {
        tocarNotaAbafadaSynth(tPlay, 0.2, bus);
      } else if (Array.isArray(st.chord) && st.chord.length) {
        st.chord.forEach(function(cn, ci) {
          tocarNotaSynth(cn.midi, tPlay + ci * 0.02, Math.max(0.45, stepSec * 1.5), st.pm ? 0.12 : 0.16, instrumento, bus);
        });
      } else if (st.tech === 'b½') {
        tocarNotaBendSynth(st.midi, 1, tPlay, Math.max(0.32, stepSec * 1.25), 0.19, instrumento, bus);
      } else if (st.tech === 'b1') {
        tocarNotaBendSynth(st.midi, 2, tPlay, Math.max(0.35, stepSec * 1.3), 0.19, instrumento, bus);
      } else if (st.midi > 0) {
        const vol = st.pm ? 0.13 : ((st.tech === 'H' || st.tech === 'P') ? 0.16 : 0.2);
        tocarNotaSynth(st.midi, tPlay, st.pm ? Math.min(0.18, durNota) : durNota, vol, instrumento, bus);
      }

      // Destaque estritamente isolado na(s) corda(s)/casa(s) exata(s) deste passo!
      let exactList = [];
      if (Array.isArray(st.chord) && st.chord.length) {
        exactList = st.chord.map(function(cn) {
          return (cn.s !== null && cn.s !== undefined) ? (cn.s + '-' + cn.f) : String(cn.midi);
        });
      } else if (st.s !== undefined && st.s !== null && st.f !== undefined && st.f !== null && !st.dead) {
        exactList = [st.s + '-' + st.f];
      } else if (st.midi > 0) {
        exactList = [String(st.midi)];
      }
      acenderNotasAula(idAula, idx, exactList, null, Math.max(110, Math.round(stepMs * 0.84)));
    }, idx * stepMs);
    LESSON_PLAY_TIMERS.push(tId);
  });

  const totalMs = ex.steps.length * stepMs + 140;
  LESSON_PLAY_TIMERS.push(setTimeout(function() {
    if (LESSON_PLAYING_ID !== idAula) return;
    if (opcoes.loop && STUDY_FS_LOOP && STUDY_FS_ID === idAula) {
      ouvirDiagramaAula(idAula, opcoes);
    } else {
      limparDestaquesAula(idAula);
    }
  }, totalMs));
}

async function atualizarWakeLock() {
  const precisa = Boolean(TIMER_ID || METRO_RODANDO || VOC_RODANDO || TUNER_ATIVO || STAGE_ATIVO);
  const badge = document.getElementById('wakeLockBadge');
  atualizarBarraSessao();
  if (typeof atualizarBotaoMetroEnsaio === 'function') atualizarBotaoMetroEnsaio();
  if (!('wakeLock' in navigator)) return;

  if (precisa && !WAKE_LOCK) {
    try {
      WAKE_LOCK = await navigator.wakeLock.request('screen');
      badge.style.display = 'inline-flex';
      WAKE_LOCK.addEventListener('release', function() {
        WAKE_LOCK = null;
        badge.style.display = 'none';
      });
    } catch (e) { badge.style.display = 'none'; }
  } else if (!precisa && WAKE_LOCK) {
    try { await WAKE_LOCK.release(); } catch (e) {}
    WAKE_LOCK = null;
    badge.style.display = 'none';
  }
}

function atualizarBarraSessao() {
  const bar = document.getElementById('sessionBar');
  const ativa = Boolean(TIMER_ID || METRO_RODANDO);
  bar.classList.toggle('active', ativa);
  if (!ativa) return;

  const m = Math.floor(SEGUNDOS_RESTANTES / 60);
  const s = SEGUNDOS_RESTANTES % 60;
  document.getElementById('sessionTimerTxt').textContent = ('0' + m).slice(-2) + ':' + ('0' + s).slice(-2);
  document.getElementById('sessionMetroTxt').textContent = METRO_BPM + ' BPM' + (METRO_GAP_CLICK ? ' (Gap)' : '');
  document.getElementById('sessionBtnTimer').textContent = TIMER_ID ? 'Pausar' : 'Retomar';
  document.getElementById('sessionBtnMetro').style.display = METRO_RODANDO ? 'inline-flex' : 'none';
}

// ==================== TIMER ====================
function selecionarBloco(num) {
  pararTimer();
  BLOCO_ATUAL = num;
  SEGUNDOS_RESTANTES = BLOCOS_MIN[num] * 60;
  [1, 2, 3].forEach(function(n) {
    const b = document.getElementById('btnBloco' + n);
    if (b) b.classList.toggle('active', n === num);
  });
  const mapaFoco = {
    1: PLANO_HOJE ? PLANO_HOJE['Foco Bloco 5 min'] : 'Aquecimento',
    2: PLANO_HOJE ? PLANO_HOJE['Foco Bloco 15 min'] : 'Foco principal',
    3: PLANO_HOJE ? PLANO_HOJE['Foco Bloco 10 min'] : 'Improviso'
  };
  const elFocus = document.getElementById('timerFocus');
  if (elFocus) elFocus.textContent = mapaFoco[num] || '';
  atualizarDisplayTimer();
}

function atualizarDisplayTimer() {
  const m = Math.floor(SEGUNDOS_RESTANTES / 60);
  const s = SEGUNDOS_RESTANTES % 60;
  const elDisp = document.getElementById('timerDisplay');
  if (elDisp) elDisp.textContent = ('0' + m).slice(-2) + ':' + ('0' + s).slice(-2);
  const minFeitos = Math.floor(SEGUNDOS_PRATICADOS / 60);
  const elAcum = document.getElementById('timerAcumulado');
  if (elAcum) elAcum.textContent = minFeitos + ' min';
  const elIdEdit = document.getElementById('regIdEdit');
  const elMin = document.getElementById('regMinutos');
  if (minFeitos > 0 && elIdEdit && !elIdEdit.value && elMin) {
    elMin.value = minFeitos;
  }
  atualizarBarraSessao();
}

function alternarTimer() {
  if (TIMER_ID) {
    pararTimer();
  } else {
    garantirAudioCtx();
    if (SEGUNDOS_RESTANTES <= 0) SEGUNDOS_RESTANTES = BLOCOS_MIN[BLOCO_ATUAL] * 60;
    const btnT = document.getElementById('btnTimerToggle');
    if (btnT) btnT.textContent = 'Pausar';
    TIMER_ID = setInterval(function() {
      SEGUNDOS_RESTANTES--;
      SEGUNDOS_PRATICADOS++;
      atualizarDisplayTimer();
      if (SEGUNDOS_RESTANTES <= 0) {
        pararTimer();
        tocarSomFimBloco();
        mostrarToast('Bloco ' + BLOCO_ATUAL + ' concluído');
      }
    }, 1000);
    atualizarWakeLock();
  }
}

function pararTimer() {
  if (TIMER_ID) { clearInterval(TIMER_ID); TIMER_ID = null; }
  const btnT = document.getElementById('btnTimerToggle');
  if (btnT) btnT.textContent = 'Iniciar';
  atualizarWakeLock();
}

function resetarTimer() {
  pararTimer();
  SEGUNDOS_RESTANTES = BLOCOS_MIN[BLOCO_ATUAL] * 60;
  atualizarDisplayTimer();
}

function tocarSomFimBloco() {
  try {
    garantirAudioCtx();
    const agora = AUDIO_CTX.currentTime;
    [72, 76, 79].forEach(function(midi, idx) {
      tocarNotaSynth(midi, agora + idx * 0.14, 0.35, 0.2);
    });
  } catch (e) {}
}

// ==================== PRECISION LOOKAHEAD METRONOME + GAP CLICK + SUBDIV + RAMP + RUDIMENTS ====================
let METRO_SUBDIV = 1;
let METRO_TAP_TIMES = [];
let METRO_RAMP_ATIVO = false;
let METRO_STEP_COUNT = 0;
let METRO_RUDIMENTO = '';

const RUDIMENTOS_BATERIA = {
  single: ['R', 'L', 'R', 'L'],
  double: ['R', 'R', 'L', 'L'],
  paradiddle: ['R', 'L', 'R', 'R', 'L', 'R', 'L', 'L'],
  paradiddle_inv: ['R', 'L', 'L', 'R', 'L', 'R', 'R', 'L'],
  double_paradiddle: ['R', 'L', 'R', 'L', 'R', 'R', 'L', 'R', 'L', 'R', 'L', 'L'],
  triple_paradiddle: ['R', 'L', 'R', 'L', 'R', 'L', 'R', 'R', 'L', 'R', 'L', 'R', 'L', 'R', 'L', 'L'],
  paradiddle_diddle: ['R', 'L', 'R', 'R', 'L', 'L'],
  flam: ['lR', 'rL', 'lR', 'rL'],
  flam_tap: ['lR', 'R', 'rL', 'L'],
  flam_accent: ['lR', 'L', 'R', 'rL', 'R', 'L'],
  drag: ['llR', 'rrL', 'llR', 'rrL'],
  five_stroke: ['R', 'R', 'L', 'L', 'R', 'L', 'L', 'R', 'R', 'L'],
  triplet_rll: ['R', 'L', 'L'],
  triplet_rrl: ['R', 'R', 'L'],
  swiss_triplet: ['lR', 'R', 'L']
};

function renderizarRudimento() {
  const strip = document.getElementById('metroRudimentStrip');
  if (!strip) return;
  const padrao = RUDIMENTOS_BATERIA[METRO_RUDIMENTO];
  if (!padrao) {
    strip.style.display = 'none';
    strip.innerHTML = '';
    return;
  }
  strip.style.display = 'flex';
  strip.innerHTML = padrao.map(function(hand, idx) {
    const maoPrincipal = hand.slice(-1) === 'R' ? 'hand-r' : 'hand-l';
    return '<span class="rud-step ' + maoPrincipal + '" data-rud-idx="' + idx + '">' + esc(hand) + '</span>';
  }).join('');
}

function alterarRudimento() {
  const sel = document.getElementById('metroRudimento');
  METRO_RUDIMENTO = sel ? sel.value : '';
  METRO_STEP_COUNT = 0;
  const ehTercina = ['triplet_rll', 'triplet_rrl', 'flam_accent', 'swiss_triplet', 'double_paradiddle', 'paradiddle_diddle'].indexOf(METRO_RUDIMENTO) !== -1;
  if (ehTercina) {
    const subSel = document.getElementById('metroSubdiv');
    if (subSel) subSel.value = '3';
    METRO_SUBDIV = 3;
  } else if (METRO_RUDIMENTO) {
    const subSel = document.getElementById('metroSubdiv');
    if (subSel && METRO_SUBDIV === 1) {
      subSel.value = '2';
      METRO_SUBDIV = 2;
    }
  }
  renderizarRudimento();
}

function renderizarBolinhasCompasso() {
  let html = '';
  for (let i = 0; i < METRO_COMPASSO; i++) {
    html += '<div class="beat-dot ' + (i === 0 ? 'accent' : '') + '"></div>';
  }
  document.getElementById('beatDots').innerHTML = html;
}

function alterarCompasso() {
  METRO_COMPASSO = Number(document.getElementById('metroCompasso').value) || 4;
  METRO_BEAT_COUNT = 0;
  METRO_STEP_COUNT = 0;
  renderizarBolinhasCompasso();
}

function alterarSubdivisao() {
  METRO_SUBDIV = Math.max(1, Math.min(4, Number(document.getElementById('metroSubdiv').value) || 1));
  METRO_BEAT_COUNT = 0;
  METRO_STEP_COUNT = 0;
}

function alternarGapClick(ativo) {
  METRO_GAP_CLICK = Boolean(ativo);
  METRO_BEAT_COUNT = 0;
  METRO_STEP_COUNT = 0;
  atualizarBarraSessao();
}

function alternarRampaBpm(ativo) {
  METRO_RAMP_ATIVO = Boolean(ativo);
  const cfg = document.getElementById('metroRampConfig');
  if (cfg) cfg.style.display = METRO_RAMP_ATIVO ? 'flex' : 'none';
  METRO_BEAT_COUNT = 0;
  METRO_STEP_COUNT = 0;
}

function registrarTapTempo() {
  const agora = performance.now();
  if (METRO_TAP_TIMES.length && (agora - METRO_TAP_TIMES[METRO_TAP_TIMES.length - 1]) > 2500) {
    METRO_TAP_TIMES = [];
  }
  METRO_TAP_TIMES.push(agora);
  if (METRO_TAP_TIMES.length > 5) METRO_TAP_TIMES.shift();

  if (METRO_TAP_TIMES.length >= 2) {
    let soma = 0;
    for (let i = 1; i < METRO_TAP_TIMES.length; i++) {
      soma += (METRO_TAP_TIMES[i] - METRO_TAP_TIMES[i - 1]);
    }
    const mediaMs = soma / (METRO_TAP_TIMES.length - 1);
    const bpm = Math.round(60000 / mediaMs);
    if (isFinite(bpm)) definirBpm(bpm);
  }
}

function definirBpm(valor) {
  METRO_BPM = Math.max(40, Math.min(220, Number(valor) || 90));
  document.getElementById('bpmValor').textContent = METRO_BPM;
  document.getElementById('bpmSlider').value = METRO_BPM;
  atualizarBarraSessao();
  atualizarBotaoMetroImproviso();
}

function ajustarBpm(delta) { definirBpm(METRO_BPM + delta); }

function alternarMetronomo() {
  if (METRO_RODANDO) {
    pararMetronomo();
  } else {
    garantirAudioCtx();
    METRO_RODANDO = true;
    METRO_BEAT_COUNT = 0;
    METRO_STEP_COUNT = 0;
    METRO_NEXT_NOTE_TIME = AUDIO_CTX.currentTime + 0.04;
    document.getElementById('btnMetroToggle').textContent = 'Parar';
    document.getElementById('btnMetroToggle').classList.remove('btn-primary');
    document.getElementById('btnMetroToggle').classList.add('btn-danger');
    METRO_SCHEDULER_ID = setInterval(agendarBatidasMetronomo, 25);
    atualizarWakeLock();
  }
  atualizarBotaoMetroImproviso();
}

function agendarBatidasMetronomo() {
  if (!METRO_RODANDO || !AUDIO_CTX) return;
  while (METRO_NEXT_NOTE_TIME < AUDIO_CTX.currentTime + 0.1) {
    const subdiv = METRO_SUBDIV || 1;
    const stepAtual = METRO_STEP_COUNT;
    const subIdx = stepAtual % subdiv;
    const beatTotal = Math.floor(stepAtual / subdiv);
    const beatIdx = beatTotal % METRO_COMPASSO;
    const barTotal = Math.floor(beatTotal / METRO_COMPASSO);
    const barIdx = barTotal % 4;
    const ehMudo = METRO_GAP_CLICK && barIdx === 3;
    const ehCabeca = subIdx === 0;
    const ehForte = ehCabeca && beatIdx === 0;
    const tempoAgendado = METRO_NEXT_NOTE_TIME;

    if (ehCabeca && beatIdx === 0 && barTotal > 0 && METRO_RAMP_ATIVO) {
      const passo = Math.max(1, Number(document.getElementById('metroRampPasso').value) || 2);
      const aCada = Math.max(1, Number(document.getElementById('metroRampCompassos').value) || 4);
      const maxBpm = Math.max(50, Math.min(220, Number(document.getElementById('metroRampMax').value) || 160));
      if (barTotal % aCada === 0 && METRO_BPM < maxBpm) {
        definirBpm(Math.min(maxBpm, METRO_BPM + passo));
      }
    }

    if (!ehMudo) {
      const osc = AUDIO_CTX.createOscillator();
      const gain = AUDIO_CTX.createGain();
      osc.type = 'triangle';
      if (ehForte) {
        osc.frequency.setValueAtTime(1200, tempoAgendado);
        gain.gain.setValueAtTime(0.34, tempoAgendado);
        gain.gain.exponentialRampToValueAtTime(0.001, tempoAgendado + 0.042);
      } else if (ehCabeca) {
        osc.frequency.setValueAtTime(780, tempoAgendado);
        gain.gain.setValueAtTime(0.18, tempoAgendado);
        gain.gain.exponentialRampToValueAtTime(0.001, tempoAgendado + 0.042);
      } else {
        osc.frequency.setValueAtTime(540, tempoAgendado);
        gain.gain.setValueAtTime(0.09, tempoAgendado);
        gain.gain.exponentialRampToValueAtTime(0.001, tempoAgendado + 0.025);
      }
      osc.connect(gain);
      gain.connect(AUDIO_CTX.destination);
      osc.start(tempoAgendado);
      osc.stop(tempoAgendado + (ehCabeca ? 0.045 : 0.028));
    }

    const atrasoVisual = Math.max(0, (tempoAgendado - AUDIO_CTX.currentTime) * 1000);
    if (ehCabeca) {
      setTimeout(function() {
        if (!METRO_RODANDO) return;
        document.querySelectorAll('.beat-dot').forEach(function(d, idx) {
          d.classList.toggle('active', idx === beatIdx);
          d.classList.toggle('muted-bar', ehMudo && idx === beatIdx);
        });
      }, atrasoVisual);
      METRO_BEAT_COUNT++;
    }

    const padraoRud = RUDIMENTOS_BATERIA[METRO_RUDIMENTO];
    if (padraoRud && padraoRud.length) {
      const rudIdx = stepAtual % padraoRud.length;
      setTimeout(function() {
        if (!METRO_RODANDO) return;
        document.querySelectorAll('#metroRudimentStrip .rud-step').forEach(function(el, idx) {
          el.classList.toggle('active', idx === rudIdx);
        });
      }, atrasoVisual);
    }

    METRO_NEXT_NOTE_TIME += (60.0 / METRO_BPM) / subdiv;
    METRO_STEP_COUNT++;
  }
}

function pararMetronomo() {
  METRO_RODANDO = false;
  if (METRO_SCHEDULER_ID) { clearInterval(METRO_SCHEDULER_ID); METRO_SCHEDULER_ID = null; }
  document.getElementById('btnMetroToggle').textContent = 'Tocar';
  document.getElementById('btnMetroToggle').classList.remove('btn-danger');
  document.getElementById('btnMetroToggle').classList.add('btn-primary');
  document.querySelectorAll('.beat-dot').forEach(function(d) {
    d.classList.remove('active');
    d.classList.remove('muted-bar');
  });
  document.querySelectorAll('#metroRudimentStrip .rud-step').forEach(function(el) {
    el.classList.remove('active');
  });
  atualizarWakeLock();
  atualizarBotaoMetroImproviso();
}

document.addEventListener('keydown', function(ev) {
  if (document.body.classList.contains('app-locked') || STAGE_ATIVO) return;
  const tag = (ev.target && ev.target.tagName) ? ev.target.tagName.toLowerCase() : '';
  if (tag === 'input' || tag === 'textarea' || tag === 'select' || (ev.target && ev.target.isContentEditable)) return;
  if (ev.metaKey || ev.ctrlKey || ev.altKey) return;

  if (ev.key === ' ') {
    ev.preventDefault();
    alternarMetronomo();
  } else if (ev.key === 't' || ev.key === 'T') {
    ev.preventDefault();
    registrarTapTempo();
  } else if (ev.key === '+' || ev.key === '=') {
    ev.preventDefault();
    ajustarBpm(5);
  } else if (ev.key === '-') {
    ev.preventDefault();
    ajustarBpm(-5);
  }
});

// ==================== DIARIO (FULL CRUD + 1 PERGUNTA GENÉRICA POR STATUS) ====================
const PERGUNTAS_STATUS_DIARIO = {
  Travado: 'Em qual ponto específico a prática perdeu fluidez hoje, e o que você percebeu acontecendo nesse momento?',
  Oscilando: 'O que se manteve consistente ao longo da sessão e em quais momentos a execução ainda perdeu estabilidade?',
  Focado: 'Qual detalhe da sua execução ou escuta concentrou mais a sua atenção durante esta prática?',
  Evoluindo: 'O que você sentiu responder com mais segurança hoje em comparação às sessões anteriores?',
  Fluindo: 'Em que momento a prática soou mais natural e musical, e o que mais te agradou no resultado de hoje?'
};

function normalizarStatusDiario(valor) {
  const mapaLegado = { 'Leve': 'Fluindo', 'Desafiador': 'Oscilando' };
  const norm = mapaLegado[valor] || valor;
  const validos = ['Travado', 'Oscilando', 'Focado', 'Evoluindo', 'Fluindo'];
  return validos.indexOf(norm) !== -1 ? norm : 'Focado';
}

function atualizarPerguntasDiario() {
  const status = normalizarStatusDiario(SENSACAO_SELECIONADA);
  const label = document.getElementById('labelPerguntaStatus');
  if (label) label.textContent = PERGUNTAS_STATUS_DIARIO[status] || PERGUNTAS_STATUS_DIARIO.Focado;
}

function selecionarSensacao(botao) {
  SENSACAO_SELECIONADA = botao.getAttribute('data-sensacao');
  botao.parentElement.querySelectorAll('.seg-btn').forEach(function(b) {
    b.classList.toggle('active', b === botao);
  });
  atualizarPerguntasDiario();
}

function definirSensacaoUI(valor) {
  SENSACAO_SELECIONADA = normalizarStatusDiario(valor);
  document.querySelectorAll('[data-sensacao]').forEach(function(b) {
    b.classList.toggle('active', b.getAttribute('data-sensacao') === SENSACAO_SELECIONADA);
  });
  atualizarPerguntasDiario();
}

function editarPraticaSalva(btn) {
  const id = btn.getAttribute('data-id');
  const item = (APP_STATE.diarioCompleto || []).find(function(r) { return r['ID Sessão'] === id; });
  if (!item) return;

  document.getElementById('regIdEdit').value = item['ID Sessão'];
  document.getElementById('regInstrumento').value = item['Instrumento'] || 'Guitarra';
  document.getElementById('regMinutos').value = item['Minutos Praticados'] || '30';
  document.getElementById('regData').value = item['Data'] || APP_STATE.dataIso;
  document.getElementById('regTipo').value = item['Tipo de Registro'] || 'Treino Livre';
  document.getElementById('regBpm').value = item['BPM Alcançado'] || '';
  document.getElementById('regMusicaApp').value = item['Música ou App Externo'] || '';
  document.getElementById('regAnotacoes').value = item['Anotações'] || '';
  const pSt = document.getElementById('regPerguntaStatus');
  if (pSt) pSt.value = '';
  definirSensacaoUI(item['Sensação']);

  document.getElementById('diarioDetalhesExtras').style.display = 'block';
  document.getElementById('btnMaisDetalhesDiario').textContent = '- Ocultar opcionais';
  document.getElementById('drawerDiario').classList.add('open');
  document.getElementById('btnToggleDiarioDrawer').textContent = 'Fechar';
  document.getElementById('diarioEditTag').style.display = 'inline-flex';
  document.getElementById('diarioEditTag').textContent = 'Editando sessão de ' + formatarDataBr(item['Data']);
  document.getElementById('btnCancelarEdicaoDiario').style.display = 'inline-flex';
  document.getElementById('btnSalvarDiario').textContent = 'Atualizar sessão';
  document.getElementById('cardDiarioForm').scrollIntoView({ behavior: 'smooth' });
}

function cancelarEdicaoDiario() {
  document.getElementById('regIdEdit').value = '';
  document.getElementById('formDiario').reset();
  document.getElementById('regData').value = APP_STATE.dataIso;
  document.getElementById('regMinutos').value = '30';
  const pSt = document.getElementById('regPerguntaStatus');
  if (pSt) pSt.value = '';
  definirSensacaoUI('Focado');
  document.getElementById('diarioEditTag').style.display = 'none';
  document.getElementById('btnCancelarEdicaoDiario').style.display = 'none';
  document.getElementById('btnSalvarDiario').textContent = 'Salvar sessão';
  document.getElementById('drawerDiario').classList.remove('open');
  document.getElementById('btnToggleDiarioDrawer').textContent = '+ Nova sessão';
  popularSeletorInstrumentos();
  atualizarPerguntasDiario();
}

const OFFLINE_DIARIO_KEY = 'COACH_MUSICAL_OFFLINE_DIARIO';
let OFFLINE_SYNC_EM_ANDAMENTO = false;

function lerFilaOfflineDiario() {
  try {
    const raw = localStorage.getItem(OFFLINE_DIARIO_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch (e) {
    return [];
  }
}

function salvarFilaOfflineDiario(fila) {
  try {
    if (fila && fila.length) localStorage.setItem(OFFLINE_DIARIO_KEY, JSON.stringify(fila));
    else localStorage.removeItem(OFFLINE_DIARIO_KEY);
  } catch (e) {}
  atualizarBannerOfflineDiario();
}

function atualizarBannerOfflineDiario() {
  const banner = document.getElementById('diarioOfflineBanner');
  const txt = document.getElementById('diarioOfflineTexto');
  if (!banner || !txt) return;
  const fila = lerFilaOfflineDiario();
  if (!fila.length) {
    banner.style.display = 'none';
    return;
  }
  banner.style.display = 'flex';
  txt.textContent = fila.length + (fila.length === 1 ? ' sessão pendente na fila offline' : ' sessões pendentes na fila offline');
}

function removerItemOfflineDiario(offlineId) {
  const fila = lerFilaOfflineDiario().filter(function(x) { return x._offlineId !== offlineId; });
  salvarFilaOfflineDiario(fila);
  renderizarDiarioRecente();
  mostrarToast('Registro offline removido');
}

async function sincronizarFilaOfflineDiario(silencioso) {
  if (OFFLINE_SYNC_EM_ANDAMENTO) return;
  const fila = lerFilaOfflineDiario();
  if (!fila.length) return;
  if (!navigator.onLine) {
    if (!silencioso) mostrarToast('Ainda sem conexão com a internet');
    return;
  }

  OFFLINE_SYNC_EM_ANDAMENTO = true;
  const btn = document.getElementById('btnSincOfflineDiario');
  if (btn) { btn.disabled = true; btn.textContent = 'Sincronizando...'; }

  let restantes = fila.slice();
  let sincronizados = 0;
  let ultimaLista = null;

  try {
    while (restantes.length > 0) {
      const atual = restantes[0];
      const payloadEnvio = Object.assign({}, atual);
      delete payloadEnvio._offlineId;
      ultimaLista = await chamarApi('salvarPratica', payloadEnvio);
      restantes.shift();
      sincronizados++;
      salvarFilaOfflineDiario(restantes);
    }
    if (ultimaLista && APP_STATE) {
      APP_STATE.diarioCompleto = ultimaLista;
      salvarCacheLocal();
      renderizarHomeStudio();
      renderizarDiarioRecente();
      renderizarDashboardEvolucao();
    }
    if (sincronizados > 0) {
      mostrarToast(sincronizados + (sincronizados === 1 ? ' sessão offline sincronizada' : ' sessões offline sincronizadas'));
    }
  } catch (err) {
    if (!silencioso) mostrarToast('Erro ao sincronizar fila: ' + (err && err.message ? err.message : 'sem conexão'));
  } finally {
    OFFLINE_SYNC_EM_ANDAMENTO = false;
    if (btn) { btn.disabled = false; btn.textContent = 'Sincronizar agora'; }
    atualizarBannerOfflineDiario();
  }
}

function ehErroDeRede(err) {
  const msg = String(err && err.message ? err.message : err).toLowerCase();
  return !navigator.onLine || msg.indexOf('conexão') !== -1 || msg.indexOf('network') !== -1 || msg.indexOf('failed to fetch') !== -1;
}

function enviarDiario(event) {
  event.preventDefault();
  const btn = document.getElementById('btnSalvarDiario');
  const idEdit = document.getElementById('regIdEdit').value;
  btn.disabled = true; btn.textContent = 'Salvando...';

  const registroLivre = (document.getElementById('regAnotacoes') ? document.getElementById('regAnotacoes').value : '').trim();
  const respStatus = (document.getElementById('regPerguntaStatus') ? document.getElementById('regPerguntaStatus').value : '').trim();
  const pergStatus = (document.getElementById('labelPerguntaStatus') ? document.getElementById('labelPerguntaStatus').textContent : '').trim();

  const partesNotas = [];
  if (registroLivre) partesNotas.push(registroLivre);
  if (respStatus) partesNotas.push('• ' + pergStatus + '\n' + respStatus);
  const anotacoesCombinadas = partesNotas.join('\n\n').slice(0, 3900);

  const payload = {
    idSessao: idEdit,
    data: document.getElementById('regData').value || APP_STATE.dataIso,
    instrumento: document.getElementById('regInstrumento').value,
    minutos: document.getElementById('regMinutos').value,
    tipoRegistro: document.getElementById('regTipo').value,
    sensacao: SENSACAO_SELECIONADA,
    musicaOuApp: document.getElementById('regMusicaApp').value.trim(),
    bpm: document.getElementById('regBpm').value.trim(),
    anotacoes: anotacoesCombinadas
  };

  if (!idEdit && !navigator.onLine) {
    const fila = lerFilaOfflineDiario();
    fila.push(Object.assign({ _offlineId: 'OFF-' + Date.now() }, payload));
    salvarFilaOfflineDiario(fila);
    renderizarDiarioRecente();
    cancelarEdicaoDiario();
    btn.disabled = false;
    mostrarToast('Sem internet: sessão salva na fila offline', 'warn');
    return;
  }

  // Atualização otimista para resposta imediata (< 100ms)
  const snapshotAnterior = (APP_STATE.diarioCompleto || []).slice();
  if (!idEdit) {
    const tempItem = {
      'ID Sessão': 'TMP-' + Date.now(),
      'Data': payload.data,
      'Instrumento': payload.instrumento,
      'Minutos Praticados': String(payload.minutos),
      'Tipo de Registro': payload.tipoRegistro,
      'Sensação': payload.sensacao,
      'ID Aula Ref': payload.idAulaRef,
      'Música ou App Externo': payload.musicaOuApp,
      'BPM Alcançado': payload.bpm,
      'Anotações': payload.anotacoes
    };
    APP_STATE.diarioCompleto = snapshotAnterior.concat([tempItem]);
    renderizarHomeStudio();
    renderizarDiarioRecente();
    renderizarDashboardEvolucao();
    cancelarEdicaoDiario();
    btn.disabled = false;
    mostrarToast('Sessão salva', 'success');
  }

  chamarApi('salvarPratica', payload)
    .then(function(listaAtualizada) {
      APP_STATE.diarioCompleto = listaAtualizada;
      salvarCacheLocal();
      renderizarHomeStudio();
      renderizarDiarioRecente();
      renderizarDashboardEvolucao();
      if (idEdit) {
        cancelarEdicaoDiario();
        btn.disabled = false;
        mostrarToast('Sessão atualizada', 'success');
      }
    })
    .catch(function(erro) {
      APP_STATE.diarioCompleto = snapshotAnterior;
      if (!idEdit && ehErroDeRede(erro)) {
        const fila = lerFilaOfflineDiario();
        fila.push(Object.assign({ _offlineId: 'OFF-' + Date.now() }, payload));
        salvarFilaOfflineDiario(fila);
        renderizarHomeStudio();
        renderizarDiarioRecente();
        renderizarDashboardEvolucao();
        btn.disabled = false;
        mostrarToast('Sem conexão: sessão movida para a fila offline', 'warn');
        return;
      }
      renderizarHomeStudio();
      renderizarDiarioRecente();
      renderizarDashboardEvolucao();
      btn.disabled = false;
      btn.textContent = idEdit ? 'Atualizar sessão' : 'Salvar sessão';
      mostrarToast('Erro ao salvar: ' + erro.message, 'error');
    });
}

async function excluirPraticaSalva(btn) {
  const id = btn.getAttribute('data-id');
  const ok = await confirmarAcao('Excluir este registro de prática?', 'Excluir prática', 'Excluir');
  if (!ok) return;

  const snapshot = (APP_STATE.diarioCompleto || []).slice();
  APP_STATE.diarioCompleto = snapshot.filter(function(item) { return item['ID Sessão'] !== id; });
  renderizarHomeStudio();
  renderizarDiarioRecente();
  renderizarDashboardEvolucao();
  mostrarToast('Registro excluído', 'success');

  chamarApi('excluirPratica', { idSessao: id })
    .then(function(listaAtualizada) {
      APP_STATE.diarioCompleto = listaAtualizada;
      salvarCacheLocal();
      renderizarHomeStudio();
      renderizarDiarioRecente();
      renderizarDashboardEvolucao();
    })
    .catch(function(e) {
      APP_STATE.diarioCompleto = snapshot;
      renderizarHomeStudio();
      renderizarDiarioRecente();
      renderizarDashboardEvolucao();
      mostrarToast('Erro: ' + e.message, 'error');
    });
}

function alternarVerTodosDiario() {
  DIARIO_VER_TODOS = !DIARIO_VER_TODOS;
  document.getElementById('btnVerTodosDiario').textContent = DIARIO_VER_TODOS ? 'Mostrar 10' : 'Ver todos';
  renderizarDiarioRecente();
}

function alternarExpandirDiario(id) {
  DIARIO_ABERTO_ID = (DIARIO_ABERTO_ID === id) ? null : id;
  renderizarDiarioRecente();
}

function classePillSensacao(sens) {
  if (sens === 'Fluindo' || sens === 'Leve') return 'pill pill-ok';
  if (sens === 'Evoluindo' || sens === 'Focado') return 'pill pill-accent';
  if (sens === 'Oscilando' || sens === 'Desafiador') return 'pill pill-warn';
  if (sens === 'Travado') return 'pill pill-danger';
  return 'pill';
}

function renderizarDiarioRecente() {
  atualizarBannerOfflineDiario();
  const lista = document.getElementById('listaDiario');
  const filtroInst = document.getElementById('filtroDiarioInst').value || 'Todos';

  const pendentes = lerFilaOfflineDiario()
    .filter(function(p) { return filtroInst === 'Todos' || p.instrumento === filtroInst; })
    .slice().reverse()
    .map(function(p) {
      return {
        _offline: true,
        'ID Sessão': p._offlineId,
        'Data': p.data,
        'Instrumento': p.instrumento,
        'Minutos Praticados': p.minutos,
        'Tipo de Registro': p.tipoRegistro,
        'Sensação': p.sensacao,
        'Música ou App Externo': p.musicaOuApp,
        'BPM Alcançado': p.bpm,
        'Anotações': p.anotacoes
      };
    });

  let sincronizados = (APP_STATE.diarioCompleto || []).filter(function(item) {
    return filtroInst === 'Todos' || item['Instrumento'] === filtroInst;
  }).slice().reverse();

  let itens = pendentes.concat(sincronizados);
  if (!DIARIO_VER_TODOS) itens = itens.slice(0, 12);

  if (!itens.length) {
    lista.innerHTML = '<p>Nenhum registro encontrado.</p>';
    return;
  }

  const rowsHtml = itens.map(function(item) {
    const id = item['ID Sessão'];
    const aberto = DIARIO_ABERTO_ID === id;
    const subLinha = [
      formatarDataBr(item['Data']),
      item['Tipo de Registro'],
      item['Música ou App Externo'] || ''
    ].filter(Boolean).join(' • ');

    let detalheHtml = '';
    if (aberto) {
      const metaExtras = [
        item['Minutos Praticados'] ? ('Duração: ' + item['Minutos Praticados'] + ' min') : '',
        item['BPM Alcançado'] ? ('BPM: ' + item['BPM Alcançado']) : '',
        item['Tipo de Registro'] ? ('Tipo: ' + item['Tipo de Registro']) : '',
        item['Música ou App Externo'] ? ('Ref: ' + item['Música ou App Externo']) : ''
      ].filter(Boolean).join(' • ');

      const acoesHtml = item._offline
        ? '<button type="button" class="btn btn-xs btn-primary" onclick="sincronizarFilaOfflineDiario(false)">Sincronizar agora</button>' +
          '<button type="button" class="btn btn-xs btn-danger" onclick="removerItemOfflineDiario(\'' + esc(id) + '\')">Descartar</button>'
        : '<button type="button" class="btn btn-xs" data-id="' + esc(id) + '" onclick="editarPraticaSalva(this)">Editar</button>' +
          '<button type="button" class="btn btn-xs btn-danger" data-id="' + esc(id) + '" onclick="excluirPraticaSalva(this)">Excluir</button>';

      detalheHtml =
        '<div class="compact-detail">' +
          '<p style="color:var(--text-soft);font-size:13px;margin-bottom:6px;">' + esc(metaExtras) + '</p>' +
          (item['Anotações'] ? '<p style="color:var(--text);font-size:13.5px;margin-bottom:10px;white-space:pre-wrap;">' + esc(item['Anotações']) + '</p>' : '<p style="font-size:12.5px;margin-bottom:10px;">Sem anotações adicionais.</p>') +
          '<div class="row-wrap">' + acoesHtml + '</div>' +
        '</div>';
    }

    return '<div class="compact-item ' + (aberto ? 'open' : '') + (item._offline ? ' offline-pending-item' : '') + '">' +
      '<button type="button" class="compact-row" data-id="' + esc(id) + '" onclick="alternarExpandirDiario(this.getAttribute(\'data-id\'))">' +
        '<div class="compact-main">' +
          '<div class="compact-title">' + emojiInst(item['Instrumento']) + '</div>' +
          '<div class="compact-sub">' + esc(subLinha) + '</div>' +
        '</div>' +
        '<div class="compact-right">' +
          (item._offline ? '<span class="pill pill-warn">Pendente</span>' : '') +
          '<span class="pill">' + esc(item['Minutos Praticados']) + ' min</span>' +
          (item['Sensação'] ? '<span class="' + classePillSensacao(item['Sensação']) + '">' + esc(item['Sensação']) + '</span>' : '') +
          '<svg class="compact-chevron" viewBox="0 0 24 24"><polyline points="6 9 12 15 18 9"></polyline></svg>' +
        '</div>' +
      '</button>' +
      detalheHtml +
    '</div>';
  }).join('');

  lista.innerHTML = '<div class="compact-list">' + rowsHtml + '</div>';
}

function atualizarBannerOffline() {
  const banner = document.getElementById('offlineBanner');
  if (!banner) return;
  banner.style.display = navigator.onLine ? 'none' : 'flex';
}

window.addEventListener('online', function() {
  atualizarBannerOffline();
  mostrarToast('Conexão restabelecida', 'success');
  if (temSessaoLocalValida()) {
    sincronizarFilaOfflineDiario(true);
  }
});

window.addEventListener('offline', function() {
  atualizarBannerOffline();
  mostrarToast('Você está offline — usando dados em cache', 'warn');
});

document.addEventListener('DOMContentLoaded', atualizarBannerOffline);

// ==================== IMPROVISO ====================
function selecionarNivelImproviso(nivel) {
  IMPROVISO_NIVEL = nivel;
  document.getElementById('btnImpBasico').classList.toggle('active', nivel === 'Básico');
  document.getElementById('btnImpInter').classList.toggle('active', nivel === 'Intermediário');
  document.getElementById('btnImpAvanc').classList.toggle('active', nivel === 'Avançado');
}

function transporGrauParaAcorde(grau, rootIndex) {
  const mapa = {
    'I': [0, ''], 'I7': [0, '7'], 'i': [0, 'm'],
    'ii': [2, 'm'], 'II': [2, ''],
    'iii': [4, 'm'], 'bIII': [3, ''],
    'IV': [5, ''], 'IV7': [5, '7'], 'iv': [5, 'm'],
    'V': [7, ''], 'V7': [7, '7'], 'v': [7, 'm'],
    'vi': [9, 'm'], 'bVI': [8, ''],
    'vii': [11, 'dim'], 'bVII': [10, '']
  };
  const clean = grau.trim();
  const info = mapa[clean];
  if (!info) return clean;
  return NOTAS_CROMATICAS[(rootIndex + info[0]) % 12] + info[1];
}

function sortearImproviso() {
  const instEscolhidoSelect = document.getElementById('impInstrumento').value;
  const ativos = obterListaInstrumentosAtivos(false);
  const instrumentoAlvo = instEscolhidoSelect === 'Aleatório'
    ? ativos[Math.floor(Math.random() * ativos.length)]
    : instEscolhidoSelect;

  const bancoInst = IMPROVISO_ESPECIFICO[instrumentoAlvo] || IMPROVISO_ESPECIFICO['Guitarra'];
  const doNivel = bancoInst.filter(function(item) { return item.nivel === IMPROVISO_NIVEL; });
  const proposta = (doNivel.length ? doNivel : bancoInst)[Math.floor(Math.random() * (doNivel.length ? doNivel.length : bancoInst.length))];

  const tonsComuns = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
  const tom = tonsComuns[Math.floor(Math.random() * tonsComuns.length)];
  const rootIdx = NOTAS_CROMATICAS.indexOf(tom);

  const listaProg = (APP_STATE.improviso || []).filter(function(item) { return item['Nível'] === IMPROVISO_NIVEL; });
  const baseProg = listaProg.length ? listaProg : (APP_STATE.improviso || []);
  const progItem = baseProg.length ? baseProg[Math.floor(Math.random() * baseProg.length)] : null;

  const minBpm = proposta.bpmMin || (progItem ? Number(progItem['BPM Mínimo']) : 80);
  const maxBpm = proposta.bpmMax || (progItem ? Number(progItem['BPM Máximo']) : 110);
  const bpmSorteado = Math.floor(Math.random() * (maxBpm - minBpm + 1)) + minBpm;
  const compasso = proposta.compasso || (progItem ? Number(progItem['Compasso']) : 4);

  let blocoHarmoniaHtml = '';
  if (proposta.usaAcordes && progItem) {
    const acordes = String(progItem['Progressão em Graus'] || '')
      .split('-')
      .map(function(g) { return transporGrauParaAcorde(g, rootIdx); })
      .join('  •  ');
    blocoHarmoniaHtml =
      '<div class="chords-big">' + esc(acordes) + '</div>' +
      '<p style="text-align:center;margin-bottom:10px;">Tom: ' + esc(tom) + ' • Graus: ' + esc(progItem['Progressão em Graus']) + ' (' + esc(progItem['Estilo']) + ')</p>';
    if (instrumentoAlvo === 'Guitarra' || instrumentoAlvo === 'Piano' || instrumentoAlvo === 'Baixo') {
      blocoHarmoniaHtml += '<p style="color:var(--text-soft);margin-bottom:6px;"><strong>Escala sugerida:</strong> ' + esc(progItem['Escala Sugerida']) + ' em ' + esc(tom) + '</p>';
    }
  } else if (instrumentoAlvo === 'Voz') {
    blocoHarmoniaHtml =
      '<div style="margin:12px 0;text-align:center;">' +
        '<button type="button" class="btn btn-sm" onclick="tocarNotaSynth(' + (60 + rootIdx) + ', 0, 1.4, 0.22)">🔊 Nota de referência (' + esc(tom) + ')</button>' +
      '</div>';
  }

  IMPROVISO_SORTEADO = { instrumento: instrumentoAlvo, bpm: bpmSorteado, compasso: compasso };

  document.getElementById('improvisoResultado').innerHTML =
    '<div class="improviso-box">' +
      '<div class="row-between" style="margin-bottom:10px;">' +
        '<span class="pill pill-accent">' + emojiInst(instrumentoAlvo) + '</span>' +
        '<span class="pill">' + bpmSorteado + ' BPM • ' + (compasso === 6 ? '6/8' : compasso + '/4') + '</span>' +
      '</div>' +
      '<h3 style="margin-bottom:8px;">' + esc(proposta.titulo) + '</h3>' +
      '<p style="color:var(--text);margin-bottom:10px;">' + esc(proposta.foco) + '</p>' +
      blocoHarmoniaHtml +
      '<p style="margin-bottom:14px;"><strong>Observação técnica:</strong> ' + esc(proposta.dica) + '</p>' +
      '<button class="btn btn-primary" id="btnMetroImp" onclick="tocarMetronomoImproviso()" style="width:100%;">Iniciar metrônomo neste andamento</button>' +
    '</div>';
  atualizarBotaoMetroImproviso();
}

function tocarMetronomoImproviso() {
  if (!IMPROVISO_SORTEADO) return;
  if (METRO_RODANDO) {
    pararMetronomo();
  } else {
    document.getElementById('metroCompasso').value = String(IMPROVISO_SORTEADO.compasso);
    alterarCompasso();
    definirBpm(IMPROVISO_SORTEADO.bpm);
    alternarMetronomo();
  }
}

function atualizarBotaoMetroImproviso() {
  const btn = document.getElementById('btnMetroImp');
  if (!btn) return;
  if (METRO_RODANDO) {
    btn.textContent = 'Parar metrônomo (' + METRO_BPM + ' BPM)';
    btn.classList.remove('btn-primary'); btn.classList.add('btn-danger');
  } else {
    btn.textContent = 'Iniciar metrônomo neste andamento';
    btn.classList.remove('btn-danger'); btn.classList.add('btn-primary');
  }
}

// ==================== QUIZ DE TEORIA & PERCEPCAO ====================
function selecionarModoQuiz(modo) {
  QUIZ_MODO = modo;
  document.getElementById('btnQuizModoEscrita').classList.toggle('active', modo === 'escrita');
  document.getElementById('btnQuizModoOuvido').classList.toggle('active', modo === 'ouvido');
  document.getElementById('quizConfigEscrita').style.display = modo === 'escrita' ? 'block' : 'none';
  document.getElementById('quizConfigOuvido').style.display = modo === 'ouvido' ? 'block' : 'none';
  document.getElementById('quizAreaContainer').innerHTML = '';
}

function embaralhar(arr) {
  const copia = arr.slice();
  for (let i = copia.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = copia[i]; copia[i] = copia[j]; copia[j] = tmp;
  }
  return copia;
}

function gerarQuestaoOuvido(tipo) {
  const intervalosDef = [
    { nome: 'Terça Menor (3m)', iv: [0, 3], exp: 'Intervalo de 3 semitons.' },
    { nome: 'Terça Maior (3M)', iv: [0, 4], exp: 'Intervalo de 4 semitons.' },
    { nome: 'Quarta Justa (4J)', iv: [0, 5], exp: 'Intervalo de 5 semitons.' },
    { nome: 'Quinta Justa (5J)', iv: [0, 7], exp: 'Intervalo de 7 semitons (base do power chord).' },
    { nome: 'Oitava Justa (8J)', iv: [0, 12], exp: 'Intervalo de 12 semitons.' }
  ];
  const acordesDef = [
    { nome: 'Acorde Maior', iv: [0, 4, 7], exp: 'Tríade Maior: Tônica, 3ª Maior e 5ª Justa.' },
    { nome: 'Acorde Menor', iv: [0, 3, 7], exp: 'Tríade Menor: Tônica, 3ª Menor e 5ª Justa.' },
    { nome: 'Acorde Diminuto', iv: [0, 3, 6], exp: 'Tríade Diminuta: Tônica, 3ª Menor e 5ª Diminuta.' },
    { nome: 'Acorde Maj7', iv: [0, 4, 7, 11], exp: 'Tétrade Maior com 7ª Maior (11 semitons).' },
    { nome: 'Acorde Dominante (7)', iv: [0, 4, 7, 10], exp: 'Tétrade Maior com 7ª Menor (10 semitons).' }
  ];

  const usarAcorde = tipo === 'acordes' || (tipo === 'misto' && Math.random() > 0.5);
  const pool = usarAcorde ? acordesDef : intervalosDef;
  const correto = pool[Math.floor(Math.random() * pool.length)];
  const erradas = embaralhar(pool.filter(function(p) { return p.nome !== correto.nome; })).slice(0, 3);
  const opcoesObj = embaralhar([correto].concat(erradas));
  const rootMidi = 57 + Math.floor(Math.random() * 10);

  return {
    ehOuvido: true,
    ehAcorde: usarAcorde,
    rootMidi: rootMidi,
    intervals: correto.iv,
    tema: usarAcorde ? 'Percepção • Acordes' : 'Percepção • Intervalos',
    pergunta: usarAcorde ? 'Identifique a qualidade do acorde executado:' : 'Identifique o intervalo entre as duas notas:',
    opcoes: opcoesObj.map(function(o) { return o.nome; }),
    correta: opcoesObj.indexOf(correto),
    explicacao: correto.exp
  };
}

function iniciarRodadaQuiz() {
  QUIZ_IDX = 0;
  QUIZ_ACERTOS = 0;
  QUIZ_RESPONDIDA = false;

  if (QUIZ_MODO === 'escrita') {
    const nivel = document.getElementById('quizFiltroNivel').value;
    const banco = (APP_STATE.quizBanco || []).filter(function(q) {
      return nivel === 'Todos' || q.nivel === nivel;
    });
    QUIZ_RODADA = embaralhar(banco).slice(0, 5);
  } else {
    const tipoOuv = document.getElementById('quizTipoOuvido').value;
    QUIZ_RODADA = [];
    for (let i = 0; i < 5; i++) QUIZ_RODADA.push(gerarQuestaoOuvido(tipoOuv));
  }

  if (!QUIZ_RODADA.length) { mostrarToast('Nenhuma questão disponível'); return; }
  renderizarQuestaoQuiz();
  if (QUIZ_MODO === 'ouvido') tocarSomQuestaoQuiz();
}

function tocarSomQuestaoQuiz() {
  const q = QUIZ_RODADA[QUIZ_IDX];
  if (!q || !q.ehOuvido) return;
  garantirAudioCtx();
  const now = AUDIO_CTX.currentTime + 0.05;
  if (q.ehAcorde) {
    q.intervals.forEach(function(iv, i) { tocarNotaSynth(q.rootMidi + iv, now + i * 0.07, 1.25, 0.17); });
  } else {
    tocarNotaSynth(q.rootMidi + q.intervals[0], now, 0.55, 0.22);
    tocarNotaSynth(q.rootMidi + q.intervals[1], now + 0.52, 0.75, 0.22);
  }
}

function renderizarQuestaoQuiz() {
  const container = document.getElementById('quizAreaContainer');
  if (QUIZ_IDX >= QUIZ_RODADA.length) {
    const pct = Math.round((QUIZ_ACERTOS / QUIZ_RODADA.length) * 100);
    container.innerHTML =
      '<div class="improviso-box" style="text-align:center;">' +
        '<div class="label">Resultado</div>' +
        '<h2 style="color:var(--accent);font-size:36px;margin-bottom:4px;">' + QUIZ_ACERTOS + ' / ' + QUIZ_RODADA.length + '</h2>' +
        '<p style="margin-bottom:16px;">Acertos: ' + pct + '% (' + (QUIZ_MODO === 'ouvido' ? 'Percepção Auditiva' : 'Teoria Musical') + ').</p>' +
        '<div class="btn-row">' +
          '<button type="button" class="btn btn-primary" id="btnRegistrarQuizDiario" onclick="registrarQuizNoDiario()">Registrar no Diário</button>' +
          '<button type="button" class="btn" onclick="iniciarRodadaQuiz()">Nova rodada</button>' +
        '</div>' +
      '</div>';
    return;
  }

  const q = QUIZ_RODADA[QUIZ_IDX];
  QUIZ_RESPONDIDA = false;
  const btnOuvir = q.ehOuvido
    ? '<div style="margin:12px 0;"><button type="button" class="btn btn-primary" onclick="tocarSomQuestaoQuiz()" style="width:100%;">🔊 Reproduzir áudio</button></div>'
    : '';

  const optsHtml = q.opcoes.map(function(op, idx) {
    return '<button type="button" class="quiz-option" data-quiz-opt="' + idx + '" onclick="responderQuiz(' + idx + ')">' + esc(op) + '</button>';
  }).join('');

  container.innerHTML =
    '<div class="improviso-box">' +
      '<div class="row-between" style="margin-bottom:10px;">' +
        '<span class="pill pill-accent">' + esc(q.tema || 'Teoria') + '</span>' +
        '<span class="pill">' + (QUIZ_IDX + 1) + ' / ' + QUIZ_RODADA.length + '</span>' +
      '</div>' +
      '<h3 style="margin-bottom:12px;">' + esc(q.pergunta) + '</h3>' +
      btnOuvir +
      '<div>' + optsHtml + '</div>' +
      '<div id="quizFeedbackArea"></div>' +
    '</div>';
}

function responderQuiz(idxEscolhido) {
  if (QUIZ_RESPONDIDA) return;
  QUIZ_RESPONDIDA = true;
  const q = QUIZ_RODADA[QUIZ_IDX];
  const acertou = idxEscolhido === q.correta;
  if (acertou) QUIZ_ACERTOS++;

  document.querySelectorAll('[data-quiz-opt]').forEach(function(btn) {
    const idx = Number(btn.getAttribute('data-quiz-opt'));
    btn.disabled = true;
    if (idx === q.correta) btn.classList.add('correct');
    else if (idx === idxEscolhido && !acertou) btn.classList.add('wrong');
  });

  document.getElementById('quizFeedbackArea').innerHTML =
    '<div class="quiz-feedback">' +
      '<strong style="color:' + (acertou ? 'var(--ok)' : 'var(--danger)') + ';">' + (acertou ? 'Correto.' : 'Incorreto.') + '</strong> ' +
      esc(q.explicacao) +
      '<div style="margin-top:12px;"><button type="button" class="btn btn-primary" onclick="proximaQuestaoQuiz()" style="width:100%;">' + (QUIZ_IDX + 1 < QUIZ_RODADA.length ? 'Próxima questão' : 'Concluir rodada') + '</button></div>' +
    '</div>';
}

function proximaQuestaoQuiz() {
  QUIZ_IDX++;
  renderizarQuestaoQuiz();
  if (QUIZ_MODO === 'ouvido' && QUIZ_IDX < QUIZ_RODADA.length) tocarSomQuestaoQuiz();
}

function registrarQuizNoDiario() {
  const btn = document.getElementById('btnRegistrarQuizDiario');
  btn.disabled = true; btn.textContent = 'Salvando...';

  const payload = {
    data: APP_STATE.dataIso,
    instrumento: 'Teoria Musical',
    minutos: 10,
    tipoRegistro: 'Treino Livre',
    sensacao: QUIZ_ACERTOS >= 4 ? 'Leve' : 'Desafiador',
    musicaOuApp: QUIZ_MODO === 'ouvido' ? 'Quiz Percepção Auditiva' : 'Quiz Teoria Escrita',
    bpm: '',
    anotacoes: 'Resultado: ' + QUIZ_ACERTOS + '/' + QUIZ_RODADA.length + '.'
  };

  chamarApi('salvarPratica', payload)
    .then(function(listaAtualizada) {
      APP_STATE.diarioCompleto = listaAtualizada;
      salvarCacheLocal();
      renderizarDiarioRecente();
      renderizarDashboardEvolucao();
      btn.textContent = 'Registrado no Diário';
      mostrarToast('Sessão de Teoria registrada');
    })
    .catch(function(e) {
      btn.disabled = false; btn.textContent = 'Registrar no Diário';
      mostrarToast('Erro: ' + e.message);
    });
}

// ==================== TIMBRES (FULL CRUD) ====================
function atualizarOpcoesPedais(limparAtuais) {
  const equip = document.getElementById('timEquip').value;
  const lista = MODULOS_POR_EQUIP[equip] || [{ tipo: 'Amp', nome: 'Painel Geral', knobs: ['Gain', 'Tone', 'Level'] }];
  const amps = [];
  const pedais = [];
  lista.forEach(function(m, idx) {
    const opt = '<option value="' + idx + '">' + esc(m.nome) + '</option>';
    if (m.tipo === 'Amp') amps.push(opt); else pedais.push(opt);
  });

  let html = '';
  if (amps.length) html += '<optgroup label="Amplificadores">' + amps.join('') + '</optgroup>';
  if (pedais.length) html += '<optgroup label="Pedais e Efeitos">' + pedais.join('') + '</optgroup>';
  document.getElementById('timModuloSelect').innerHTML = html;

  if (limparAtuais) {
    TIMBRE_MODULOS_ATUAIS = [];
    renderizarModulosEditor();
  }
}

function adicionarModuloTimbre() {
  const equip = document.getElementById('timEquip').value;
  const idx = Number(document.getElementById('timModuloSelect').value) || 0;
  const base = (MODULOS_POR_EQUIP[equip] || [])[idx];
  if (!base) return;
  const knobsObj = {};
  base.knobs.forEach(function(k) { knobsObj[k] = 5; });
  TIMBRE_MODULOS_ATUAIS.push({ tipo: base.tipo || 'Pedal', nome: base.nome, knobs: knobsObj });
  renderizarModulosEditor();
}

function removerModuloTimbre(idx) {
  TIMBRE_MODULOS_ATUAIS.splice(idx, 1);
  renderizarModulosEditor();
}

function ajustarKnobEditor(btn) {
  const modIdx = Number(btn.getAttribute('data-mod'));
  const knobNome = btn.getAttribute('data-knob');
  const delta = Number(btn.getAttribute('data-delta'));
  const atual = Number(TIMBRE_MODULOS_ATUAIS[modIdx].knobs[knobNome]) || 0;
  TIMBRE_MODULOS_ATUAIS[modIdx].knobs[knobNome] = Math.max(0, Math.min(10, Math.round((atual + delta) * 2) / 2));
  renderizarModulosEditor();
}

function desenharKnobSvg(valor, corPonteiro) {
  const v = Math.max(0, Math.min(10, Number(valor) || 0));
  const angulo = -135 + (v / 10) * 270;
  const claro = ehTemaClaro();
  const cor = corPonteiro === '#e4e4e7' && claro ? '#52525b' : (corPonteiro || (claro ? '#ca8a04' : '#facc15'));
  const outerFill = claro ? '#e4e4e7' : '#27272a';
  const outerStroke = claro ? '#a1a1aa' : '#52525b';
  const innerFill = claro ? '#ffffff' : '#111114';
  const txtFill = claro ? '#111113' : '#f4f4f5';
  return '<svg viewBox="0 0 48 48" width="48" height="48">' +
    '<circle cx="24" cy="24" r="19" fill="' + outerFill + '" stroke="' + outerStroke + '" stroke-width="2.2"/>' +
    '<circle cx="24" cy="24" r="14" fill="' + innerFill + '"/>' +
    '<g transform="rotate(' + angulo + ' 24 24)">' +
      '<line x1="24" y1="24" x2="24" y2="8" stroke="' + cor + '" stroke-width="3" stroke-linecap="round"/>' +
    '</g>' +
    '<text x="24" y="46" fill="' + txtFill + '" font-size="9.5" font-weight="700" text-anchor="middle">' + v + '</text>' +
  '</svg>';
}

function renderizarModulosEditor() {
  const container = document.getElementById('timModulosContainer');
  if (!TIMBRE_MODULOS_ATUAIS.length) {
    container.innerHTML = '<p style="font-size:13px;">Selecione um amplificador ou pedal acima para configurar os knobs.</p>';
    return;
  }

  container.innerHTML = TIMBRE_MODULOS_ATUAIS.map(function(mod, modIdx) {
    const ehAmp = mod.tipo === 'Amp';
    const badge = ehAmp ? '<span class="badge-amp">AMP</span>' : '<span class="badge-pedal">PEDAL</span>';
    const cor = ehAmp ? '#facc15' : '#e4e4e7';

    const knobsHtml = Object.keys(mod.knobs).map(function(k) {
      const val = mod.knobs[k];
      return '<div class="knob-card">' +
        desenharKnobSvg(val, cor) +
        '<div class="knob-label">' + esc(k) + '</div>' +
        '<div class="knob-mini-btns">' +
          '<button type="button" class="knob-mini-btn" data-mod="' + modIdx + '" data-knob="' + esc(k) + '" data-delta="-0.5" onclick="ajustarKnobEditor(this)">-</button>' +
          '<button type="button" class="knob-mini-btn" data-mod="' + modIdx + '" data-knob="' + esc(k) + '" data-delta="0.5" onclick="ajustarKnobEditor(this)">+</button>' +
        '</div>' +
      '</div>';
    }).join('');

    return '<div class="pedal-editor-box">' +
      '<div class="row-between">' +
        '<div style="display:flex;align-items:center;gap:8px;">' + badge + '<strong style="font-size:13px;">' + esc(mod.nome) + '</strong></div>' +
        '<button type="button" class="btn btn-xs btn-danger" onclick="removerModuloTimbre(' + modIdx + ')">Remover</button>' +
      '</div>' +
      '<div class="knobs-row">' + knobsHtml + '</div>' +
    '</div>';
  }).join('');
}

function editarTimbreSalvo(btn) {
  const idTimbre = btn.getAttribute('data-id');
  const t = (APP_STATE.timbres || []).find(function(item) { return item['ID Timbre'] === idTimbre; });
  if (!t) return;

  document.getElementById('timIdEdit').value = t['ID Timbre'];
  document.getElementById('timNome').value = t['Nome do Preset'] || '';
  document.getElementById('timInst').value = t['Instrumento'] || 'Guitarra';
  document.getElementById('timEquip').value = t['Equipamento Principal'] || 'TONEX';
  document.getElementById('timPatch').value = t['Número do Patch ou Kit'] || '';
  document.getElementById('timEstilo').value = t['Estilo de Uso'] || '';
  document.getElementById('timMic').value = t['Posição do Microfone'] || '';
  document.getElementById('timObs').value = t['Observações'] || '';

  atualizarOpcoesPedais(false);
  try {
    const parsed = JSON.parse(t['Ajustes Chave'] || '[]');
    TIMBRE_MODULOS_ATUAIS = Array.isArray(parsed) ? parsed : [];
  } catch (e) { TIMBRE_MODULOS_ATUAIS = []; }
  renderizarModulosEditor();

  document.getElementById('drawerTimbre').classList.add('open');
  document.getElementById('btnToggleTimbreDrawer').textContent = 'Fechar';
  document.getElementById('timbreEditTag').style.display = 'inline-flex';
  document.getElementById('timbreEditTag').textContent = 'Editando: ' + t['Nome do Preset'];
  document.getElementById('btnCancelarEdicaoTimbre').style.display = 'inline-flex';
  document.getElementById('btnSalvarTimbre').textContent = 'Atualizar timbre';
  document.getElementById('cardEditorTimbre').scrollIntoView({ behavior: 'smooth' });
}

function cancelarEdicaoTimbre() {
  document.getElementById('timIdEdit').value = '';
  document.getElementById('formTimbre').reset();
  document.getElementById('timbreEditTag').style.display = 'none';
  document.getElementById('btnCancelarEdicaoTimbre').style.display = 'none';
  document.getElementById('btnSalvarTimbre').textContent = 'Salvar timbre';
  document.getElementById('drawerTimbre').classList.remove('open');
  document.getElementById('btnToggleTimbreDrawer').textContent = '+ Novo timbre';
  atualizarOpcoesPedais(true);
}

function renderizarPainelTimbreSalvo(textoAjustes) {
  if (!textoAjustes) return '';
  try {
    const modulos = JSON.parse(textoAjustes);
    if (Array.isArray(modulos) && modulos.length) {
      return modulos.map(function(mod) {
        const ehAmp = mod.tipo === 'Amp';
        const badge = ehAmp ? '<span class="badge-amp">AMP</span>' : '<span class="badge-pedal">PEDAL</span>';
        const cor = ehAmp ? '#facc15' : '#e4e4e7';
        const knobsHtml = Object.keys(mod.knobs || {}).map(function(k) {
          return '<div class="knob-card">' +
            desenharKnobSvg(mod.knobs[k], cor) +
            '<div class="knob-label">' + esc(k) + '</div>' +
          '</div>';
        }).join('');
        return '<div class="amp-panel">' +
          '<div style="display:flex;align-items:center;gap:8px;">' + badge + '<strong style="font-size:12px;">' + esc(mod.nome) + '</strong></div>' +
          '<div class="knobs-row">' + knobsHtml + '</div>' +
        '</div>';
      }).join('');
    }
  } catch (e) {}
  return '<p><strong>Ajustes:</strong> ' + esc(textoAjustes) + '</p>';
}

function enviarTimbre(event) {
  event.preventDefault();
  const btn = document.getElementById('btnSalvarTimbre');
  btn.disabled = true; btn.textContent = 'Salvando...';

  const payload = {
    idTimbre: document.getElementById('timIdEdit').value,
    nome: document.getElementById('timNome').value.trim(),
    instrumento: document.getElementById('timInst').value,
    equipamento: document.getElementById('timEquip').value,
    patch: document.getElementById('timPatch').value.trim(),
    estilo: document.getElementById('timEstilo').value.trim(),
    microfone: document.getElementById('timMic').value.trim(),
    ajustes: TIMBRE_MODULOS_ATUAIS.length ? JSON.stringify(TIMBRE_MODULOS_ATUAIS) : '',
    observacoes: document.getElementById('timObs').value.trim()
  };

  chamarApi('salvarTimbre', payload)
    .then(function(listaAtualizada) {
      APP_STATE.timbres = listaAtualizada;
      salvarCacheLocal();
      renderizarTimbres();
      cancelarEdicaoTimbre();
      btn.disabled = false;
      mostrarToast(payload.idTimbre ? 'Timbre atualizado' : 'Timbre salvo');
    })
    .catch(function(e) {
      btn.disabled = false;
      btn.textContent = payload.idTimbre ? 'Atualizar timbre' : 'Salvar timbre';
      mostrarToast('Erro: ' + e.message);
    });
}

function alternarFiltroFavTimbre() {
  TIMBRE_SO_FAVORITOS = !TIMBRE_SO_FAVORITOS;
  document.getElementById('btnFiltroFavTimbre').classList.toggle('btn-primary', TIMBRE_SO_FAVORITOS);
  renderizarTimbres();
}

function toggleFavoritoTimbre(btn) {
  const id = btn.getAttribute('data-id');
  const item = (APP_STATE.timbres || []).find(function(t) { return t['ID Timbre'] === id; });
  if (!item) return;
  const novoEstado = String(item['Favorito']).toLowerCase() !== 'sim';
  item['Favorito'] = novoEstado ? 'Sim' : 'Não';
  salvarCacheLocal();
  renderizarTimbres();

  chamarApi('alternarFavoritoTimbre', { idTimbre: id, favorito: novoEstado })
    .then(function() { mostrarToast(novoEstado ? 'Adicionado aos favoritos' : 'Removido dos favoritos'); })
    .catch(function(e) { mostrarToast('Erro: ' + e.message); });
}

async function deletarTimbre(btn) {
  const idTimbre = btn.getAttribute('data-id');
  const ok = await confirmarAcao('Excluir este timbre?', 'Excluir timbre', 'Excluir');
  if (!ok) return;

  const snapshot = (APP_STATE.timbres || []).slice();
  APP_STATE.timbres = snapshot.filter(function(t) { return t['ID Timbre'] !== idTimbre; });
  renderizarTimbres();
  mostrarToast('Timbre excluído', 'success');

  chamarApi('excluirTimbre', { idTimbre: idTimbre })
    .then(function(listaAtualizada) {
      APP_STATE.timbres = listaAtualizada;
      salvarCacheLocal();
      renderizarTimbres();
    })
    .catch(function(e) {
      APP_STATE.timbres = snapshot;
      renderizarTimbres();
      mostrarToast('Erro: ' + (e && e.message ? e.message : e), 'error');
    });
}

function renderizarTimbres() {
  const filtro = document.getElementById('filtroTimbreInst').value || 'Todos';
  const lista = (APP_STATE.timbres || []).filter(function(t) {
    if (filtro !== 'Todos' && t['Instrumento'] !== filtro) return false;
    if (TIMBRE_SO_FAVORITOS && String(t['Favorito']).toLowerCase() !== 'sim') return false;
    return true;
  }).slice().reverse().sort(function(a, b) {
    const fa = String(a['Favorito']).toLowerCase() === 'sim' ? 1 : 0;
    const fb = String(b['Favorito']).toLowerCase() === 'sim' ? 1 : 0;
    return fb - fa;
  });

  const container = document.getElementById('listaTimbres');
  if (!lista.length) {
    container.innerHTML = '<p>Nenhum preset encontrado.</p>';
    return;
  }

  container.innerHTML = lista.map(function(t) {
    const fav = String(t['Favorito']).toLowerCase() === 'sim';
    const meta = [t['Equipamento Principal'], t['Número do Patch ou Kit'], t['Estilo de Uso']].filter(Boolean).join(' • ');
    return '<div class="lesson-card">' +
      '<div class="row-between" style="align-items:flex-start;">' +
        '<div><span class="pill" style="margin-bottom:6px;">' + emojiInst(t['Instrumento']) + '</span><h3>' + esc(t['Nome do Preset']) + '</h3></div>' +
        '<div style="display:flex;gap:6px;">' +
          '<button type="button" class="star-btn ' + (fav ? 'active' : '') + '" data-id="' + esc(t['ID Timbre']) + '" onclick="toggleFavoritoTimbre(this)" title="Favorito">' + (fav ? '★' : '☆') + '</button>' +
          '<button type="button" class="btn btn-xs" data-id="' + esc(t['ID Timbre']) + '" onclick="editarTimbreSalvo(this)">Editar</button>' +
          '<button type="button" class="btn btn-xs btn-danger" data-id="' + esc(t['ID Timbre']) + '" onclick="deletarTimbre(this)">Excluir</button>' +
        '</div>' +
      '</div>' +
      '<p style="color:var(--text-soft);margin-bottom:4px;">' + esc(meta) + '</p>' +
      renderizarPainelTimbreSalvo(t['Ajustes Chave']) +
      (t['Posição do Microfone'] ? '<p style="margin-top:8px;"><strong>Microfone:</strong> ' + esc(t['Posição do Microfone']) + '</p>' : '') +
      (t['Observações'] ? '<p style="margin-top:4px;">' + esc(t['Observações']) + '</p>' : '') +
    '</div>';
  }).join('');
}

// ==================== REPERTORIO (FULL CRUD) ====================
function definirBpmMusica(valor) {
  MUSICA_BPM_ATUAL = Math.max(40, Math.min(220, Number(valor) || 110));
  document.getElementById('musBpmSlider').value = MUSICA_BPM_ATUAL;
  const pct = (MUSICA_BPM_ATUAL - 40) / 180;
  const angulo = -135 + pct * 270;
  const r = 44;
  const circ = 2 * Math.PI * r;
  const arcTotal = circ * 0.75;
  const dash = arcTotal * pct;

  const claro = ehTemaClaro();
  document.getElementById('musBpmDialSvg').innerHTML =
    '<svg viewBox="0 0 120 120" width="116" height="116">' +
      '<circle cx="60" cy="60" r="' + r + '" fill="' + (claro ? '#ffffff' : '#18181b') + '" stroke="' + (claro ? '#e4e4e7' : '#27272a') + '" stroke-width="8" stroke-dasharray="' + arcTotal + ' ' + circ + '" stroke-linecap="round" transform="rotate(135 60 60)"/>' +
      '<circle cx="60" cy="60" r="' + r + '" fill="none" stroke="' + (claro ? '#eab308' : '#facc15') + '" stroke-width="8" stroke-dasharray="' + dash + ' ' + circ + '" stroke-linecap="round" transform="rotate(135 60 60)"/>' +
      '<g transform="rotate(' + angulo + ' 60 60)">' +
        '<circle cx="60" cy="22" r="4.5" fill="' + (claro ? '#111113' : '#f4f4f5') + '"/>' +
      '</g>' +
      '<text x="60" y="62" fill="' + (claro ? '#111113' : '#f4f4f5') + '" font-size="24" font-weight="800" text-anchor="middle">' + MUSICA_BPM_ATUAL + '</text>' +
      '<text x="60" y="78" fill="' + (claro ? '#71717a' : '#a1a1aa') + '" font-size="11" font-weight="600" text-anchor="middle">BPM</text>' +
    '</svg>';
}

function ajustarBpmMusica(delta) { definirBpmMusica(MUSICA_BPM_ATUAL + delta); }

function atualizarFiltrosRepertorio() {
  const lista = APP_STATE.repertorio || [];
  const listasSet = {};
  const estilosSet = {};
  const artistasSet = {};
  lista.forEach(function(m) {
    if (m['Lista Repertório']) listasSet[m['Lista Repertório']] = true;
    if (m['Estilo']) estilosSet[m['Estilo']] = true;
    if (m['Artista']) artistasSet[m['Artista']] = true;
  });

  const elLis = document.getElementById('filtroRepLista');
  const lisAtual = elLis.value || 'Todos';
  elLis.innerHTML = '<option value="Todos">Todas listas</option>' +
    Object.keys(listasSet).sort().map(function(l) { return '<option value="' + esc(l) + '">' + esc(l) + '</option>'; }).join('');
  elLis.value = listasSet[lisAtual] ? lisAtual : 'Todos';

  const elEst = document.getElementById('filtroRepEstilo');
  const estAtual = elEst.value || 'Todos';
  elEst.innerHTML = '<option value="Todos">Todos estilos</option>' +
    Object.keys(estilosSet).sort().map(function(e) { return '<option value="' + esc(e) + '">' + esc(e) + '</option>'; }).join('');
  elEst.value = estilosSet[estAtual] ? estAtual : 'Todos';

  const elArt = document.getElementById('filtroRepArtista');
  const artAtual = elArt.value || 'Todos';
  elArt.innerHTML = '<option value="Todos">Todos artistas</option>' +
    Object.keys(artistasSet).sort().map(function(a) { return '<option value="' + esc(a) + '">' + esc(a) + '</option>'; }).join('');
  elArt.value = artistasSet[artAtual] ? artAtual : 'Todos';
}

function editarMusicaSalva(btn) {
  const idMusica = btn.getAttribute('data-id');
  const m = (APP_STATE.repertorio || []).find(function(item) { return item['ID Música'] === idMusica; });
  if (!m) return;

  popularSelectListasRepertorio();
  document.getElementById('musIdEdit').value = m['ID Música'];
  document.getElementById('musTitulo').value = m['Título'] || '';
  document.getElementById('musArtista').value = m['Artista'] || '';
  document.getElementById('musLista').value = m['Lista Repertório'] || 'Banda de Rock';
  document.getElementById('boxNovaListaRep').style.display = 'none';
  document.getElementById('musEstilo').value = m['Estilo'] || 'Rock';
  document.getElementById('musTom').value = m['Tonalidade'] || '';
  document.getElementById('musTomPratica').value = m['Tom Prática'] || '';
  document.getElementById('musCapo').value = m['Capo'] || '';
  definirBpmMusica(Number(m['BPM']) || 110);
  document.getElementById('musBpmAtual').value = m['BPM Atual'] || m['BPM'] || '';
  document.getElementById('musLinkCifraClub').value = m['Link Cifra Club'] || '';
  document.getElementById('musLinkSpotify').value = m['Link Spotify'] || '';
  document.getElementById('musLinkYtMusic').value = m['Link YT Music'] || '';
  document.getElementById('musRef').value = m['Link Referência'] || '';
  document.getElementById('musNotas').value = m['Notas de Arranjo'] || '';
  const elCifra = document.getElementById('musCifraTexto');
  if (elCifra) elCifra.value = m['Cifra Texto'] || '';

  document.getElementById('drawerMusica').classList.add('open');
  document.getElementById('btnToggleMusicaDrawer').textContent = 'Fechar';
  document.getElementById('musicaEditTag').style.display = 'inline-flex';
  document.getElementById('musicaEditTag').textContent = 'Editando: ' + m['Título'];
  document.getElementById('btnCancelarEdicaoMusica').style.display = 'inline-flex';
  document.getElementById('btnSalvarMusica').textContent = 'Atualizar música';
  document.getElementById('cardEditorMusica').scrollIntoView({ behavior: 'smooth' });
}

function cancelarEdicaoMusica() {
  document.getElementById('musIdEdit').value = '';
  document.getElementById('formMusica').reset();
  definirBpmMusica(110);
  document.getElementById('boxNovaListaRep').style.display = 'none';
  document.getElementById('musicaEditTag').style.display = 'none';
  document.getElementById('btnCancelarEdicaoMusica').style.display = 'none';
  document.getElementById('btnSalvarMusica').textContent = 'Adicionar ao repertório';
  document.getElementById('drawerMusica').classList.remove('open');
  document.getElementById('btnToggleMusicaDrawer').textContent = '+ Nova música';
}

function enviarMusica(event) {
  event.preventDefault();
  const btn = document.getElementById('btnSalvarMusica');
  btn.disabled = true; btn.textContent = 'Salvando...';

  let listaRep = document.getElementById('musLista').value;
  if (listaRep === '__NOVA__') {
    listaRep = document.getElementById('musListaNova').value.trim() || 'Personalizada';
  }

  const elCifra = document.getElementById('musCifraTexto');
  const payload = {
    idMusica: document.getElementById('musIdEdit').value,
    titulo: document.getElementById('musTitulo').value.trim(),
    artista: document.getElementById('musArtista').value.trim(),
    listaRepertorio: listaRep,
    estilo: document.getElementById('musEstilo').value,
    tonalidade: document.getElementById('musTom').value,
    tomPratica: document.getElementById('musTomPratica').value || document.getElementById('musTom').value,
    capo: document.getElementById('musCapo').value.trim(),
    bpm: String(MUSICA_BPM_ATUAL),
    bpmAtual: document.getElementById('musBpmAtual').value.trim() || String(MUSICA_BPM_ATUAL),
    linkCifraClub: document.getElementById('musLinkCifraClub').value.trim(),
    linkSpotify: document.getElementById('musLinkSpotify').value.trim(),
    linkYtMusic: document.getElementById('musLinkYtMusic').value.trim(),
    linkRef: document.getElementById('musRef').value.trim(),
    notas: document.getElementById('musNotas').value.trim(),
    cifraTexto: elCifra ? elCifra.value : ''
  };

  chamarApi('salvarMusicaRepertorio', payload)
    .then(function(listaAtualizada) {
      APP_STATE.repertorio = listaAtualizada;
      salvarCacheLocal();
      popularSelectListasRepertorio();
      atualizarFiltrosRepertorio();
      renderizarRepertorio();
      renderizarDashboardEvolucao();
      cancelarEdicaoMusica();
      btn.disabled = false;
      mostrarToast(payload.idMusica ? 'Música atualizada' : 'Música adicionada');
    })
    .catch(function(e) {
      btn.disabled = false;
      btn.textContent = payload.idMusica ? 'Atualizar música' : 'Adicionar ao repertório';
      mostrarToast('Erro: ' + e.message);
    });
}

async function excluirMusica(btn) {
  const id = btn.getAttribute('data-id');
  const ok = await confirmarAcao('Excluir esta música do repertório?', 'Excluir música', 'Excluir');
  if (!ok) return;

  const snapshot = (APP_STATE.repertorio || []).slice();
  APP_STATE.repertorio = snapshot.filter(function(m) { return m['ID Música'] !== id; });
  atualizarFiltrosRepertorio();
  renderizarRepertorio();
  renderizarDashboardEvolucao();
  mostrarToast('Música excluída', 'success');

  chamarApi('excluirMusicaRepertorio', { idMusica: id })
    .then(function(novaLista) {
      APP_STATE.repertorio = novaLista;
      salvarCacheLocal();
      atualizarFiltrosRepertorio();
      renderizarRepertorio();
      renderizarDashboardEvolucao();
    })
    .catch(function(e) {
      APP_STATE.repertorio = snapshot;
      atualizarFiltrosRepertorio();
      renderizarRepertorio();
      renderizarDashboardEvolucao();
      mostrarToast('Erro: ' + (e && e.message ? e.message : e), 'error');
    });
}

function alterarStatusMusicaSelect(sel) {
  const idMusica = sel.getAttribute('data-id');
  const colunaNome = sel.getAttribute('data-col');
  const novoStatus = sel.value;
  const m = (APP_STATE.repertorio || []).find(function(item) { return item['ID Música'] === idMusica; });
  if (m) { m[colunaNome] = novoStatus; salvarCacheLocal(); renderizarDashboardEvolucao(); }

  chamarApi('atualizarStatusMusica', { idMusica: idMusica, colunaNome: colunaNome, novoStatus: novoStatus })
    .then(function() { mostrarToast('Status atualizado', 'success'); })
    .catch(function(e) { mostrarToast('Erro: ' + e.message, 'error'); });
}

function subirBpmAtualMusica(btn) {
  const idMusica = btn.getAttribute('data-id');
  const m = (APP_STATE.repertorio || []).find(function(item) { return item['ID Música'] === idMusica; });
  if (!m) return;
  const orig = Number(m['BPM']) || 110;
  const atual = Number(m['BPM Atual']) || Math.max(40, orig - 20);
  const novo = Math.min(orig, atual + 5);
  m['BPM Atual'] = String(novo);
  salvarCacheLocal();
  renderizarRepertorio();
  renderizarDashboardEvolucao();

  chamarApi('atualizarStatusMusica', { idMusica: idMusica, colunaNome: 'BPM Atual', novoStatus: String(novo) })
    .then(function() { mostrarToast('BPM atual: ' + novo, 'success'); })
    .catch(function(e) { mostrarToast('Erro: ' + e.message, 'error'); });
}

function praticarMusicaAgora(btn) {
  const idMusica = btn.getAttribute('data-id');
  const m = (APP_STATE.repertorio || []).find(function(item) { return item['ID Música'] === idMusica; });
  if (!m) return;

  const bpmAlvo = Number(m['BPM Atual']) || Number(m['BPM']) || 95;
  definirBpm(bpmAlvo);
  if (!METRO_RODANDO) alternarMetronomo();
  mostrarToast('Metrônomo: ' + bpmAlvo + ' BPM');
  if (m['Link Cifra Drive']) window.open(m['Link Cifra Drive'], '_blank');
}

function iniciarUploadCifra(btn) {
  MUSICA_UPLOAD_CIFRA_ID = btn.getAttribute('data-id');
  const input = document.getElementById('cifraFileInput');
  input.value = '';
  input.click();
}

async function removerCifra(btn) {
  const id = btn.getAttribute('data-id');
  const ok = await confirmarAcao('Desvincular a cifra desta música?', 'Remover cifra', 'Desvincular');
  if (!ok) return;
  chamarApi('removerCifraMusica', { idMusica: id })
    .then(function(listaAtualizada) {
      APP_STATE.repertorio = listaAtualizada;
      salvarCacheLocal();
      renderizarRepertorio();
      mostrarToast('Cifra removida', 'success');
    })
    .catch(function(e) { mostrarToast('Erro: ' + (e && e.message ? e.message : e), 'error'); });
}

function processarUploadCifra(event) {
  const file = event.target.files[0];
  if (!file || !MUSICA_UPLOAD_CIFRA_ID) return;
  if (file.size > 15 * 1024 * 1024) { mostrarToast('Arquivo excede o limite de 15 MB'); return; }

  mostrarToast('Enviando arquivo...');
  const reader = new FileReader();
  reader.onload = function(e) {
    const base64 = e.target.result.split(',')[1];
    chamarApi('uploadCifraDrive', { idMusica: MUSICA_UPLOAD_CIFRA_ID, base64: base64, mimeType: file.type, fileName: file.name })
      .then(function(listaAtualizada) {
        APP_STATE.repertorio = listaAtualizada;
        salvarCacheLocal();
        renderizarRepertorio();
        mostrarToast('Cifra anexada');
      })
      .catch(function(err) { mostrarToast('Erro: ' + err.message); });
  };
  reader.readAsDataURL(file);
}

function gerarSlugCifraClubClient(texto) {
  const semPar = String(texto || '').replace(/\s*\([^)]*\)/g, '');
  const principal = semPar.split('&')[0].split('/')[0].trim();
  return principal
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function obterLinksMusica(m) {
  const tit = String(m['Título'] || '').trim();
  const art = String(m['Artista'] || '').trim();
  const q = (art ? art + ' ' : '') + tit;
  const slugArt = gerarSlugCifraClubClient(art);
  const slugTit = gerarSlugCifraClubClient(tit);
  const autoCc = (slugArt && slugTit)
    ? ('https://www.cifraclub.com.br/' + slugArt + '/' + slugTit + '/')
    : ('https://www.google.com/search?q=' + encodeURIComponent('site:cifraclub.com.br ' + q));
  return {
    cifraDirect: String(m['Link Cifra Club'] || '').trim() || autoCc,
    cifraSearch: 'https://www.google.com/search?q=' + encodeURIComponent('site:cifraclub.com.br ' + q),
    spotify: String(m['Link Spotify'] || '').trim() || ('https://open.spotify.com/search/' + encodeURIComponent(q)),
    ytMusic: String(m['Link YT Music'] || '').trim() || ('https://music.youtube.com/search?q=' + encodeURIComponent(q))
  };
}

function sincronizarLinksRepertorioUI() {
  const btn = document.getElementById('btnSincLinksRep');
  btn.disabled = true; btn.textContent = 'Atualizando...';
  chamarApi('sincronizarLinksRepertorio')
    .then(function(listaAtualizada) {
      APP_STATE.repertorio = listaAtualizada;
      salvarCacheLocal();
      renderizarRepertorio();
      btn.disabled = false; btn.textContent = 'Atualizar links';
      mostrarToast('Links de Cifra Club, Spotify e YT Music sincronizados');
    })
    .catch(function(e) {
      btn.disabled = false; btn.textContent = 'Atualizar links';
      mostrarToast('Erro: ' + e.message);
    });
}

function definirTomRapidoMusica(sel) {
  const id = sel.getAttribute('data-id');
  const tom = sel.value;
  if (!tom) return;
  const m = (APP_STATE.repertorio || []).find(function(item) { return item['ID Música'] === id; });
  if (!m) return;
  const sugestoes = calcularSugestoesCapo(tom);
  const capo = sugestoes[0] || '';
  m['Tonalidade'] = tom;
  m['Tom Prática'] = tom;
  m['Capo'] = capo;
  salvarCacheLocal();
  renderizarRepertorio();

  chamarApi('atualizarStatusMusica', { idMusica: id, colunaNome: 'Tonalidade', novoStatus: tom })
    .then(function() {
      chamarApi('atualizarTomCapoMusica', { idMusica: id, tomPratica: tom, capo: capo })
        .then(function(listaAtualizada) {
          APP_STATE.repertorio = listaAtualizada;
          salvarCacheLocal();
          renderizarRepertorio();
          mostrarToast('Tom definido: ' + tom);
        })
        .catch(function(e) { mostrarToast('Erro: ' + (e && e.message ? e.message : e)); });
    })
    .catch(function(e) { mostrarToast('Erro: ' + e.message); });
}

function alternarFiltrosRepertorio() {
  const panel = document.getElementById('repFiltrosPanel');
  const btn = document.getElementById('btnToggleRepFiltros');
  if (!panel) return;
  const abriu = panel.classList.toggle('open');
  if (btn) btn.classList.toggle('btn-primary', abriu);
}

function atualizarBadgeFiltrosRepertorio() {
  const badge = document.getElementById('repFiltrosAtivosBadge');
  if (!badge) return;
  let ativos = 0;
  const ids = ['filtroRepLista', 'filtroRepEstilo', 'filtroRepArtista', 'filtroRepStatus'];
  ids.forEach(function(id) {
    const el = document.getElementById(id);
    if (el && el.value && el.value !== 'Todos' && el.value !== 'Todas') ativos++;
  });
  if (ativos > 0) {
    badge.textContent = String(ativos);
    badge.style.display = 'inline-flex';
  } else {
    badge.style.display = 'none';
  }
}

function resetarLimiteRepertorio() {
  REPERTORIO_LIMITE = 50;
  atualizarBadgeFiltrosRepertorio();
  renderizarRepertorio();
}

function carregarMaisRepertorio(todas) {
  REPERTORIO_LIMITE = todas ? 9999 : (REPERTORIO_LIMITE + 50);
  renderizarRepertorio();
}

function alternarExpandirMusica(id) {
  MUSICA_ABERTA_ID = (MUSICA_ABERTA_ID === id) ? null : id;
  renderizarRepertorio();
}

function resumoStatusMusica(m, frentes) {
  let prontas = 0, guia = 0, estudando = 0;
  frentes.forEach(function(f) {
    const st = m[f.col] || 'Não iniciado';
    if (st === 'Pronto para banda') prontas++;
    else if (st === 'Toca com guia') guia++;
    else if (st === 'Estudando') estudando++;
  });
  if (prontas > 0) return { label: prontas + ' pronto', cor: '#22c55e', stTop: 'Pronto para banda' };
  if (guia > 0) return { label: 'Com guia', cor: '#facc15', stTop: 'Toca com guia' };
  if (estudando > 0) return { label: 'Estudando', cor: '#3b82f6', stTop: 'Estudando' };
  return { label: '', cor: '#71717a', stTop: 'Não iniciado' };
}

function renderizarRepertorio() {
  const fLista = document.getElementById('filtroRepLista').value || 'Todos';
  const fEstilo = document.getElementById('filtroRepEstilo').value || 'Todos';
  const fArtista = document.getElementById('filtroRepArtista').value || 'Todos';
  const fStatus = document.getElementById('filtroRepStatus').value || 'Todos';
  const fBusca = (document.getElementById('filtroRepBusca').value || '').toLowerCase().trim();

  const frentes = [
    { label: '🎸 Guitarra', col: 'Status Guitarra' },
    { label: '🎵 Violão', col: 'Status Violão' },
    { label: '🎹 Piano', col: 'Status Piano' },
    { label: '🥁 Bateria', col: 'Status Bateria' },
    { label: '🎤 Voz', col: 'Status Voz' }
  ];
  if (baixoAtivo()) frentes.push({ label: '🎸 Baixo', col: 'Status Baixo' });

  const todas = APP_STATE.repertorio || [];
  document.getElementById('sideCountRep').textContent = String(todas.length);

  let totalProntas = 0;
  todas.forEach(function(m) {
    if (frentes.some(function(f) { return m[f.col] === 'Pronto para banda'; })) totalProntas++;
  });
  document.getElementById('repertorioResumoSub').textContent =
    todas.length + ' músicas cadastradas • ' + totalProntas + ' prontas';

  const filtradas = todas.filter(function(m) {
    if (fLista !== 'Todos' && (m['Lista Repertório'] || '') !== fLista) return false;
    if (fEstilo !== 'Todos' && (m['Estilo'] || '') !== fEstilo) return false;
    if (fArtista !== 'Todos' && (m['Artista'] || '') !== fArtista) return false;
    if (fStatus !== 'Todos') {
      const bate = frentes.some(function(f) { return (m[f.col] || 'Não iniciado') === fStatus; });
      if (!bate) return false;
    }
    if (fBusca) {
      const texto = ((m['Título'] || '') + ' ' + (m['Artista'] || '') + ' ' + (m['Estilo'] || '') + ' ' + (m['Lista Repertório'] || '') + ' ' + (m['Notas de Arranjo'] || '')).toLowerCase();
      if (texto.indexOf(fBusca) === -1) return false;
    }
    return true;
  }).slice().reverse();

  document.getElementById('repFiltradasBadge').textContent =
    filtradas.length + (filtradas.length === 1 ? ' música' : ' músicas');

  const container = document.getElementById('listaRepertorio');
  const pagBox = document.getElementById('repPaginacaoBox');

  if (!filtradas.length) {
    container.innerHTML = '<p>Nenhuma música encontrada para os filtros atuais.</p>';
    pagBox.innerHTML = '';
    return;
  }

  REPERTORIO_FILTRADO_ATUAL = filtradas;
  const visiveis = filtradas.slice(0, REPERTORIO_LIMITE);

  const rowsHtml = visiveis.map(function(m) {
    const id = m['ID Música'];
    const aberta = MUSICA_ABERTA_ID === id;
    const resumoSt = resumoStatusMusica(m, frentes);
    const tomMostrar = m['Tom Prática'] || m['Tonalidade'] || '';
    const subParts = [m['Artista'], m['Estilo'], m['Lista Repertório']].filter(Boolean).join(' • ');

    let detalheHtml = '';
    if (aberta) {
      const links = obterLinksMusica(m);
      const bpmOrig = Number(m['BPM']) || 0;
      const bpmAtual = Number(m['BPM Atual']) || bpmOrig;
      const pctBpm = bpmOrig > 0 ? Math.min(100, Math.round((bpmAtual / bpmOrig) * 100)) : 100;

      const tomOrigStr = m['Tonalidade'] || '';
      const tomSalvoPrat = m['Tom Prática'] || tomOrigStr;
      let transposeHtml = '';
      if (tomOrigStr) {
        const shiftAtual = TRANSP_POR_MUSICA.hasOwnProperty(id)
          ? TRANSP_POR_MUSICA[id]
          : calcularShiftEntreTons(tomOrigStr, tomSalvoPrat);
        const tomCalc = transporTonalidade(tomOrigStr, shiftAtual);
        const sugestoesCapo = calcularSugestoesCapo(tomCalc);
        const capoTextoCalc = sugestoesCapo.length ? sugestoesCapo.join(' • ') : '';
        const tomAlterado = tomCalc !== tomSalvoPrat || (sugestoesCapo[0] && sugestoesCapo[0] !== (m['Capo'] || ''));

        transposeHtml =
          '<div class="transpose-box">' +
            '<div class="transpose-top">' +
              '<div style="font-size:13px;">' +
                '<span style="color:var(--muted);">Tom: </span>' +
                '<strong>' + esc(tomOrigStr) + '</strong>' +
                (shiftAtual !== 0 ? ' <span style="color:var(--accent-text);font-weight:800;">→ ' + esc(tomCalc) + ' (' + (shiftAtual > 0 ? '+' : '') + shiftAtual + ' st)</span>' : '') +
              '</div>' +
              '<div style="display:flex;gap:4px;flex-wrap:wrap;">' +
                '<button type="button" class="btn btn-xs" data-id="' + esc(id) + '" data-delta="-1" onclick="ajustarTransposicaoMusica(this)">-1 st</button>' +
                '<button type="button" class="btn btn-xs" data-id="' + esc(id) + '" data-reset="1" onclick="ajustarTransposicaoMusica(this)">0</button>' +
                '<button type="button" class="btn btn-xs" data-id="' + esc(id) + '" data-delta="1" onclick="ajustarTransposicaoMusica(this)">+1 st</button>' +
                (tomAlterado ? '<button type="button" class="btn btn-primary btn-xs" data-id="' + esc(id) + '" data-tom="' + esc(tomCalc) + '" data-capo="' + esc(sugestoesCapo[0] || '') + '" onclick="salvarTransposicaoMusica(this)">Salvar tom</button>' : '') +
              '</div>' +
            '</div>' +
            '<div class="capo-line">Violão: ' + esc(m['Capo'] && !tomAlterado ? m['Capo'] : capoTextoCalc) + '</div>' +
          '</div>';
      } else {
        const optsQuickTom = '<option value="">Definir tom original...</option>' +
          TONALIDADES_LISTA.map(function(t) { return '<option value="' + esc(t) + '">' + esc(t) + '</option>'; }).join('');
        transposeHtml =
          '<div class="transpose-box">' +
            '<div class="transpose-top">' +
              '<span style="font-size:12.5px;color:var(--muted);">Tonalidade ainda não definida</span>' +
              '<select class="inline-select" style="max-width:100%;" data-id="' + esc(id) + '" onchange="definirTomRapidoMusica(this)">' + optsQuickTom + '</select>' +
            '</div>' +
          '</div>';
      }

      const bpmBarHtml = bpmOrig > 0
        ? '<div style="margin:10px 0;">' +
            '<div class="row-between" style="font-size:12px;margin-bottom:5px;">' +
              '<span style="color:var(--text-soft);">Andamento: <strong>' + bpmAtual + '</strong> / ' + bpmOrig + ' BPM (' + pctBpm + '%)</span>' +
              (bpmAtual < bpmOrig ? '<button type="button" class="btn btn-xs" data-id="' + esc(id) + '" onclick="subirBpmAtualMusica(this)">+5 BPM</button>' : '<span style="color:var(--ok);font-weight:700;">100%</span>') +
            '</div>' +
            '<div class="bar-track" style="height:7px;"><div class="bar-fill" style="width:' + pctBpm + '%;background:' + (pctBpm >= 100 ? 'var(--ok)' : 'var(--accent)') + ';"></div></div>' +
          '</div>'
        : '';

      const selectsHtml = frentes.map(function(f) {
        const valAtual = m[f.col] || 'Não iniciado';
        const opts = STATUS_REPERTORIO.map(function(st) {
          return '<option value="' + esc(st) + '"' + (st === valAtual ? ' selected' : '') + '>' + esc(st) + '</option>';
        }).join('');
        return '<div class="status-mini"><label>' + f.label + '</label>' +
          '<select data-id="' + esc(id) + '" data-col="' + esc(f.col) + '" onchange="alterarStatusMusicaSelect(this)">' + opts + '</select></div>';
      }).join('');

      const hrefCc = urlSegura(links.cifraDirect);
      const hrefCcBusca = urlSegura(links.cifraSearch);
      const hrefSp = urlSegura(links.spotify);
      const hrefYt = urlSegura(links.ytMusic);
      const hrefDrive = urlSegura(m['Link Cifra Drive']);
      const hrefRef = urlSegura(m['Link Referência']);

      detalheHtml =
        '<div class="compact-detail">' +
          '<div class="quick-links-bar">' +
            '<button type="button" class="btn btn-xs" onclick="abrirModalCifra(\'' + esc(id) + '\')">📄 ' + (m['Cifra Texto'] ? 'Ver Cifra' : '+ Colar Cifra') + '</button>' +
            (hrefCc ? '<a href="' + esc(hrefCc) + '" target="_blank" rel="noopener noreferrer" class="btn btn-xs">Cifra Club</a>' : '') +
            (hrefCcBusca ? '<a href="' + esc(hrefCcBusca) + '" target="_blank" rel="noopener noreferrer" class="btn btn-xs">Buscar Cifra</a>' : '') +
            (hrefSp ? '<a href="' + esc(hrefSp) + '" target="_blank" rel="noopener noreferrer" class="btn btn-xs">Spotify</a>' : '') +
            (hrefYt ? '<a href="' + esc(hrefYt) + '" target="_blank" rel="noopener noreferrer" class="btn btn-xs">YT Music</a>' : '') +
            (hrefRef ? '<a href="' + esc(hrefRef) + '" target="_blank" rel="noopener noreferrer" class="btn btn-xs">Referência</a>' : '') +
          '</div>' +
          (m['Notas de Arranjo'] ? '<p style="margin-bottom:8px;color:var(--text-soft);font-size:13px;">' + esc(m['Notas de Arranjo']) + '</p>' : '') +
          transposeHtml +
          bpmBarHtml +
          '<div class="status-grid">' + selectsHtml + '</div>' +
          '<div class="row-wrap" style="margin-top:12px;">' +
            '<button type="button" class="btn btn-primary btn-xs" onclick="abrirTelaTreinoMusica(\'' + esc(id) + '\')">🧠 Treinar</button>' +
            '<button type="button" class="btn btn-xs" data-id="' + esc(id) + '" onclick="editarMusicaSalva(this)">Editar</button>' +
            '<button type="button" class="btn btn-xs btn-danger" data-id="' + esc(id) + '" onclick="excluirMusica(this)">Excluir</button>' +
          '</div>' +
        '</div>';
    }

    const memProg = typeof lerProgressoMemorizacao === 'function' ? lerProgressoMemorizacao(id) : null;
    const memBadge = (memProg && typeof calcularNivelMemorizacao === 'function') ? calcularNivelMemorizacao(memProg) : null;
    const memSaude = (memProg && typeof calcularSaudeMemoria === 'function') ? calcularSaudeMemoria(memProg) : null;

    return '<div class="compact-item ' + (aberta ? 'open' : '') + '">' +
      '<button type="button" class="compact-row" data-id="' + esc(id) + '" onclick="alternarExpandirMusica(this.getAttribute(\'data-id\'))">' +
        '<div class="compact-main">' +
          '<div class="compact-title">' + esc(m['Título']) + '</div>' +
          '<div class="compact-sub">' + esc(subParts) + '</div>' +
        '</div>' +
        '<div class="compact-right">' +
          (memSaude && memSaude.classe ? '<span class="pill ' + memSaude.classe + '">' + esc(memSaude.curto) + '</span>' : '') +
          (memBadge && memBadge.nivel > 0 ? '<span class="pill">' + esc(memBadge.rotulo) + '</span>' : '') +
          (tomMostrar ? '<span class="pill pill-accent">' + esc(tomMostrar) + '</span>' : '') +
          (resumoSt.label ? '<span class="pill"><span class="status-dot-sm" style="background:' + resumoSt.cor + ';"></span>' + esc(resumoSt.label) + '</span>' : '') +
          '<svg class="compact-chevron" viewBox="0 0 24 24"><polyline points="6 9 12 15 18 9"></polyline></svg>' +
        '</div>' +
      '</button>' +
      detalheHtml +
    '</div>';
  }).join('');

  container.innerHTML = '<div class="compact-list">' + rowsHtml + '</div>';
  if (typeof renderizarSetlistsSalvos === 'function') renderizarSetlistsSalvos();
  if (typeof renderizarResumoMemoriaRepertorio === 'function') renderizarResumoMemoriaRepertorio();

  if (filtradas.length > visiveis.length) {
    const restantes = filtradas.length - visiveis.length;
    pagBox.innerHTML =
      '<div class="btn-row">' +
        '<button type="button" class="btn btn-sm" onclick="carregarMaisRepertorio(false)">Mostrar mais 50 (' + restantes + ' restantes)</button>' +
        '<button type="button" class="btn btn-ghost btn-sm" onclick="carregarMaisRepertorio(true)">Exibir todas (' + filtradas.length + ')</button>' +
      '</div>';
  } else {
    pagBox.innerHTML = '';
  }
}

// ==================== MODO ENSAIO / SETLIST (TABLET & DESKTOP) ====================
let REPERTORIO_FILTRADO_ATUAL = [];
let STAGE_ATIVO = false;
let STAGE_LISTA = [];
let STAGE_IDX = 0;
let STAGE_INICIO_MS = 0;
let STAGE_MUSICAS_VISTAS = {};

function abrirModoEnsaio(listaPersonalizada) {
  const base = (Array.isArray(listaPersonalizada) && listaPersonalizada.length)
    ? listaPersonalizada.slice()
    : ((REPERTORIO_FILTRADO_ATUAL && REPERTORIO_FILTRADO_ATUAL.length)
      ? REPERTORIO_FILTRADO_ATUAL.slice()
      : (APP_STATE && APP_STATE.repertorio ? APP_STATE.repertorio.slice() : []));

  if (!base.length) {
    mostrarToast('Nenhuma música disponível para o Modo Ensaio', 'warn');
    return;
  }

  STAGE_LISTA = base;
  STAGE_IDX = 0;
  STAGE_ATIVO = true;
  STAGE_INICIO_MS = Date.now();
  STAGE_MUSICAS_VISTAS = {};
  const overlay = document.getElementById('stageOverlay');
  if (overlay) overlay.style.display = 'flex';
  document.body.style.overflow = 'hidden';

  const sel = document.getElementById('stageQuickSelect');
  if (sel) {
    sel.innerHTML = STAGE_LISTA.map(function(m, idx) {
      return '<option value="' + idx + '">' + (idx + 1) + '. ' + esc(m['Título']) + (m['Artista'] ? ' — ' + esc(m['Artista']) : '') + '</option>';
    }).join('');
  }

  renderizarSlideEnsaio();
  atualizarWakeLock();
}

function registrarEnsaioNoDiario() {
  if (!STAGE_ATIVO || !STAGE_LISTA.length) return;
  const btn = document.getElementById('stageLogBtn');
  const minutos = Math.max(5, Math.round((Date.now() - (STAGE_INICIO_MS || Date.now())) / 60000));
  const titulos = Object.keys(STAGE_MUSICAS_VISTAS);
  const resumoMusicas = titulos.length ? titulos.slice(0, 6).join(', ') : (STAGE_LISTA[STAGE_IDX]['Título'] || 'Repertório');
  const instPadrao = (APP_STATE && APP_STATE.planoSemanal && APP_STATE.diaAtual)
    ? ((APP_STATE.planoSemanal.find(function(p) { return p['Dia da Semana'] === APP_STATE.diaAtual; }) || {})['Instrumento Principal'] || 'Guitarra')
    : 'Guitarra';

  const payload = {
    idSessao: '',
    data: (APP_STATE && APP_STATE.dataIso) ? APP_STATE.dataIso : new Date().toISOString().slice(0, 10),
    instrumento: instPadrao,
    minutos: String(minutos),
    tipoRegistro: 'Ensaio Repertório',
    sensacao: 'Leve',
    musicaOuApp: resumoMusicas,
    bpm: String(Number(STAGE_LISTA[STAGE_IDX]['BPM Atual']) || Number(STAGE_LISTA[STAGE_IDX]['BPM']) || METRO_BPM || ''),
    anotacoes: 'Registrado via Modo Ensaio (' + titulos.length + ' música(s) percorridas).'
  };

  if (btn) { btn.disabled = true; btn.textContent = 'Salvando...'; }

  const salvarOfflineFallback = function() {
    const fila = lerFilaOfflineDiario();
    fila.push(Object.assign({ _offlineId: 'OFF-' + Date.now() }, payload));
    salvarFilaOfflineDiario(fila);
    renderizarDiarioRecente();
    if (btn) { btn.disabled = false; btn.textContent = '✓ Registrado (offline)'; }
    mostrarToast('Ensaio salvo na fila offline (' + minutos + ' min)');
  };

  if (!navigator.onLine) {
    salvarOfflineFallback();
    return;
  }

  chamarApi('salvarPratica', payload)
    .then(function(listaAtualizada) {
      APP_STATE.diarioCompleto = listaAtualizada;
      salvarCacheLocal();
      renderizarDiarioRecente();
      renderizarDashboardEvolucao();
      if (btn) { btn.disabled = false; btn.textContent = '✓ Registrado!'; }
      mostrarToast('Ensaio registrado no Diário (' + minutos + ' min)');
    })
    .catch(function(err) {
      if (ehErroDeRede(err)) {
        salvarOfflineFallback();
        return;
      }
      if (btn) { btn.disabled = false; btn.textContent = '✓ Registrar no Diário'; }
      mostrarToast('Erro ao registrar: ' + (err && err.message ? err.message : err));
    });
}

// ==================== PREFERENCIAS DE MODULOS VISIVEIS ====================
const MODULES_PREF_KEY = 'COACH_MUSICAL_VISIBLE_MODULES';

function lerPreferenciasModulos() {
  const padrao = { timbres: true, improviso: true, quiz: true, voz: true, audios: true };
  try {
    const raw = localStorage.getItem(MODULES_PREF_KEY);
    if (!raw) return padrao;
    return Object.assign(padrao, JSON.parse(raw));
  } catch (e) {
    return padrao;
  }
}

function salvarPreferenciasModulos() {
  const prefs = {
    timbres: Boolean(document.getElementById('modVisTimbres') && document.getElementById('modVisTimbres').checked),
    improviso: Boolean(document.getElementById('modVisImproviso') && document.getElementById('modVisImproviso').checked),
    quiz: Boolean(document.getElementById('modVisQuiz') && document.getElementById('modVisQuiz').checked),
    voz: Boolean(document.getElementById('modVisVoz') && document.getElementById('modVisVoz').checked),
    audios: Boolean(document.getElementById('modVisAudios') && document.getElementById('modVisAudios').checked)
  };
  try { localStorage.setItem(MODULES_PREF_KEY, JSON.stringify(prefs)); } catch (e) {}
  aplicarPreferenciasModulos();
  mostrarToast('Preferências de visualização atualizadas');
}

function aplicarPreferenciasModulos() {
  const prefs = lerPreferenciasModulos();
  const mapIds = {
    timbres: 'modVisTimbres',
    improviso: 'modVisImproviso',
    quiz: 'modVisQuiz',
    voz: 'modVisVoz',
    audios: 'modVisAudios'
  };
  Object.keys(mapIds).forEach(function(k) {
    const cb = document.getElementById(mapIds[k]);
    if (cb) cb.checked = prefs[k] !== false;
  });

  const subnav = document.getElementById('ferramentasSubnav');
  if (subnav) {
    const botoes = Array.from(subnav.querySelectorAll('button[data-module]'));
    let ativoOculto = false;
    botoes.forEach(function(b) {
      const mod = b.getAttribute('data-module');
      const visivel = mod === 'coach' ? true : (prefs[mod] !== false);
      b.style.display = visivel ? '' : 'none';
      if (!visivel && b.classList.contains('active')) ativoOculto = true;
    });
    if (ativoOculto) {
      const primeiroVisivel = botoes.find(function(b) { return b.style.display !== 'none'; });
      if (primeiroVisivel) {
        abrirSubFerramenta(primeiroVisivel.getAttribute('data-sub'), primeiroVisivel);
      }
    }
  }

  const cardAudios = document.getElementById('cardEditorAudio');
  if (cardAudios) {
    cardAudios.style.display = prefs.audios !== false ? '' : 'none';
  }
}

function fecharModoEnsaio() {
  STAGE_ATIVO = false;
  const overlay = document.getElementById('stageOverlay');
  if (overlay) overlay.style.display = 'none';
  document.body.style.overflow = '';
  atualizarWakeLock();
}

function navegarEnsaio(delta) {
  if (!STAGE_ATIVO || !STAGE_LISTA.length) return;
  const novo = STAGE_IDX + delta;
  if (novo < 0 || novo >= STAGE_LISTA.length) return;
  STAGE_IDX = novo;
  if (METRO_RODANDO) pararMetronomo();
  renderizarSlideEnsaio();
}

function irParaMusicaEnsaio(idx) {
  const n = Number(idx);
  if (!isFinite(n) || n < 0 || n >= STAGE_LISTA.length) return;
  STAGE_IDX = n;
  if (METRO_RODANDO) pararMetronomo();
  renderizarSlideEnsaio();
}

function atualizarBotaoMetroEnsaio() {
  const btn = document.getElementById('stageMetroBtn');
  if (!btn || !STAGE_ATIVO || !STAGE_LISTA[STAGE_IDX]) return;
  const m = STAGE_LISTA[STAGE_IDX];
  const bpm = Number(m['BPM Atual']) || Number(m['BPM']) || METRO_BPM || 90;
  if (METRO_RODANDO) {
    btn.textContent = '■ Parar (' + METRO_BPM + ' BPM)';
    btn.classList.remove('btn-primary');
    btn.classList.add('btn-danger');
  } else {
    btn.textContent = '▶ ' + bpm + ' BPM';
    btn.classList.remove('btn-danger');
    btn.classList.add('btn-primary');
  }
}

function alternarMetronomoEnsaio() {
  if (!STAGE_ATIVO || !STAGE_LISTA[STAGE_IDX]) return;
  const m = STAGE_LISTA[STAGE_IDX];
  const bpm = Number(m['BPM Atual']) || Number(m['BPM']) || 90;
  if (!METRO_RODANDO) {
    definirBpm(bpm);
  }
  alternarMetronomo();
  atualizarBotaoMetroEnsaio();
}

function renderizarSlideEnsaio() {
  const m = STAGE_LISTA[STAGE_IDX];
  if (!m) return;
  if (m['Título']) STAGE_MUSICAS_VISTAS[m['Título']] = true;

  const total = STAGE_LISTA.length;
  const pct = total > 1 ? Math.round(((STAGE_IDX + 1) / total) * 100) : 100;
  const fill = document.getElementById('stageProgressFill');
  if (fill) fill.style.width = pct + '%';

  const counter = document.getElementById('stageCounter');
  if (counter) counter.textContent = (STAGE_IDX + 1) + ' / ' + total;

  const sel = document.getElementById('stageQuickSelect');
  if (sel) sel.value = String(STAGE_IDX);

  const prevBtn = document.getElementById('stagePrevBtn');
  const nextBtn = document.getElementById('stageNextBtn');
  if (prevBtn) prevBtn.disabled = STAGE_IDX === 0;
  if (nextBtn) nextBtn.disabled = STAGE_IDX >= total - 1;

  const tomOrig = m['Tonalidade'] || '—';
  const tomPrat = m['Tom Prática'] || tomOrig;
  const capo = m['Capo'] || 'Sem capo';
  const bpmOrig = m['BPM'] || '—';
  const bpmAtual = m['BPM Atual'] || bpmOrig;
  const links = obterLinksMusica(m);

  const hrefCc = urlSegura(links.cifraDirect);
  const hrefPdf = urlSegura(m['Link Cifra Drive']);
  const hrefSp = urlSegura(links.spotify);
  const hrefYt = urlSegura(links.ytMusic);
  const hrefRef = urlSegura(m['Link Referência']);

  const metaSub = [m['Artista'], m['Estilo'], m['Lista Repertório']].filter(Boolean).join(' • ');

  const body = document.getElementById('stageBody');
  if (body) {
    body.innerHTML =
      '<div class="stage-card">' +
        '<div class="stage-meta-sub">' + esc(metaSub || 'Repertório') + '</div>' +
        '<h2 class="stage-song-title">' + esc(m['Título']) + '</h2>' +
        '<div class="stage-telemetry">' +
          '<div class="stage-stat">' +
            '<span class="stage-stat-label">Tom de Prática</span>' +
            '<span class="stage-stat-val accent">' + esc(tomPrat) + '</span>' +
            (tomOrig !== tomPrat ? '<span class="stage-stat-sub">Original: ' + esc(tomOrig) + '</span>' : '') +
          '</div>' +
          '<div class="stage-stat">' +
            '<span class="stage-stat-label">Capotraste</span>' +
            '<span class="stage-stat-val">' + esc(capo) + '</span>' +
          '</div>' +
          '<div class="stage-stat">' +
            '<span class="stage-stat-label">Andamento</span>' +
            '<span class="stage-stat-val mono">' + esc(bpmAtual) + ' <small>BPM</small></span>' +
            (bpmOrig !== bpmAtual && bpmOrig !== '—' ? '<span class="stage-stat-sub">Alvo: ' + esc(bpmOrig) + ' BPM</span>' : '') +
          '</div>' +
        '</div>' +
        (m['Notas de Arranjo']
          ? '<div class="stage-notes"><div class="label" style="margin-bottom:6px;">Notas de Arranjo</div><p>' + esc(m['Notas de Arranjo']) + '</p></div>'
          : '') +
        (m['Cifra Texto']
          ? '<div class="stage-cifra-toolbar">' +
              '<span style="font-size:12px;font-weight:700;color:var(--text-soft);">Cifra na tela</span>' +
              '<div class="row-wrap">' +
                '<button type="button" class="btn btn-primary btn-xs" id="btnStageScrollToggle" onclick="alternarRolagemEnsaio()">▶ Rolagem</button>' +
                '<button type="button" class="btn btn-xs" id="btnStageScrollSpeed" onclick="ciclarVelocidadeRolagemEnsaio()">Vel: Normal</button>' +
              '</div>' +
            '</div>' +
            '<div class="stage-cifra-box" id="stageCifraBox">' + destacarAcordesHtml(m['Cifra Texto']) + '</div>'
          : '') +
        '<div class="stage-links">' +
          (!m['Cifra Texto'] ? '<button type="button" class="btn btn-primary stage-link-btn" onclick="abrirModalCifra(\'' + esc(m['ID Música']) + '\')">+ Colar Cifra</button>' : '') +
          (hrefCc ? '<a href="' + esc(hrefCc) + '" target="_blank" rel="noopener noreferrer" class="btn stage-link-btn">Cifra Club</a>' : '') +
          (hrefSp ? '<a href="' + esc(hrefSp) + '" target="_blank" rel="noopener noreferrer" class="btn stage-link-btn">Spotify</a>' : '') +
          (hrefYt ? '<a href="' + esc(hrefYt) + '" target="_blank" rel="noopener noreferrer" class="btn stage-link-btn">YT Music</a>' : '') +
          (hrefRef ? '<a href="' + esc(hrefRef) + '" target="_blank" rel="noopener noreferrer" class="btn stage-link-btn">Referência</a>' : '') +
        '</div>' +
      '</div>';
  }

  pararRolagemEnsaio();
  atualizarBotaoMetroEnsaio();
}

let STAGE_SCROLL_ID = null;
let STAGE_SCROLL_SPEED_IDX = 1; // 0: Lenta (80ms), 1: Normal (50ms), 2: Rápida (28ms)
const STAGE_SCROLL_SPEEDS = [
  { label: 'Lenta', ms: 80 },
  { label: 'Normal', ms: 50 },
  { label: 'Rápida', ms: 28 }
];

function pararRolagemEnsaio() {
  if (STAGE_SCROLL_ID) {
    clearInterval(STAGE_SCROLL_ID);
    STAGE_SCROLL_ID = null;
  }
  const btn = document.getElementById('btnStageScrollToggle');
  if (btn) btn.textContent = '▶ Rolagem';
}

function alternarRolagemEnsaio() {
  if (STAGE_SCROLL_ID) {
    pararRolagemEnsaio();
    return;
  }
  const box = document.getElementById('stageCifraBox');
  if (!box) return;
  const btn = document.getElementById('btnStageScrollToggle');
  if (btn) btn.textContent = '⏸ Pausar';
  const cfg = STAGE_SCROLL_SPEEDS[STAGE_SCROLL_SPEED_IDX] || STAGE_SCROLL_SPEEDS[1];
  STAGE_SCROLL_ID = setInterval(function() {
    if (!STAGE_ATIVO || !box) { pararRolagemEnsaio(); return; }
    box.scrollTop += 1;
    if (box.scrollTop + box.clientHeight >= box.scrollHeight - 2) {
      pararRolagemEnsaio();
    }
  }, cfg.ms);
}

function ciclarVelocidadeRolagemEnsaio() {
  STAGE_SCROLL_SPEED_IDX = (STAGE_SCROLL_SPEED_IDX + 1) % STAGE_SCROLL_SPEEDS.length;
  const cfg = STAGE_SCROLL_SPEEDS[STAGE_SCROLL_SPEED_IDX];
  const btn = document.getElementById('btnStageScrollSpeed');
  if (btn) btn.textContent = 'Vel: ' + cfg.label;
  if (STAGE_SCROLL_ID) {
    pararRolagemEnsaio();
    alternarRolagemEnsaio();
  }
}

document.addEventListener('keydown', function(ev) {
  if (!STAGE_ATIVO) return;
  const tag = (ev.target && ev.target.tagName) ? ev.target.tagName.toLowerCase() : '';
  if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
  if (ev.key === 'Escape') {
    fecharModoEnsaio();
  } else if (ev.key === 'ArrowRight') {
    ev.preventDefault();
    navegarEnsaio(1);
  } else if (ev.key === 'ArrowLeft') {
    ev.preventDefault();
    navegarEnsaio(-1);
  } else if (ev.key === ' ') {
    ev.preventDefault();
    alternarMetronomoEnsaio();
  }
});

// ==================== LAB.IA (GEMINI) ====================
function atualizarStatusGeminiUI() {
  const ok = Boolean(APP_STATE && APP_STATE.geminiConfigurada);
  const viaEnv = Boolean(APP_STATE && APP_STATE.geminiViaEnv);
  const sel = document.getElementById('inputGeminiModel');
  const modeloSalvo = (APP_STATE && APP_STATE.configuracoes && APP_STATE.configuracoes['GEMINI_MODEL']) || 'gemini-3.8-flash';
  if (sel) {
    const existeOpt = Array.from(sel.options).some(function(o) { return o.value === modeloSalvo; });
    sel.value = existeOpt ? modeloSalvo : 'gemini-3.8-flash';
  }
  const modeloAtual = sel ? sel.value : modeloSalvo;
  const statusEl = document.getElementById('statusGeminiTexto');
  const btnToggle = document.getElementById('btnToggleApiGemini');
  const box = document.getElementById('boxChaveGemini');
  if (statusEl) {
    statusEl.textContent = ok
      ? ('✓ Chave Gemini ativa' + (viaEnv ? ' (servidor)' : ' na nuvem') + ' • ' + modeloAtual)
      : 'Informe sua chave da API Gemini uma única vez para ativar o Lab.IA.';
  }
  if (btnToggle) {
    btnToggle.textContent = ok ? 'Alterar chave' : 'Configurar chave';
  }
  if (box) {
    box.style.display = ok ? 'none' : 'block';
  }
}

function alternarCaixaChaveGemini() {
  const box = document.getElementById('boxChaveGemini');
  box.style.display = box.style.display === 'none' ? 'block' : 'none';
}

function salvarModeloGeminiRapido() {
  const sel = document.getElementById('inputGeminiModel');
  if (!sel) return;
  const modelo = sel.value || 'gemini-3.8-flash';
  if (APP_STATE && APP_STATE.configuracoes) {
    APP_STATE.configuracoes['GEMINI_MODEL'] = modelo;
    salvarCacheLocal();
  }
  atualizarStatusGeminiUI();
  chamarApi('salvarModeloGemini', { modelo: modelo })
    .then(function(resMod) {
      if (APP_STATE && APP_STATE.configuracoes) APP_STATE.configuracoes['GEMINI_MODEL'] = resMod.modelo;
      salvarCacheLocal();
      atualizarStatusGeminiUI();
      mostrarToast('Modelo Lab.IA alterado para ' + resMod.modelo, 'success');
    })
    .catch(function(e) {
      mostrarToast('Erro ao salvar modelo: ' + e.message, 'error');
    });
}

function salvarConfigApiGemini() {
  const btn = document.getElementById('btnSalvarChaveGemini');
  const key = document.getElementById('inputGeminiKey').value.trim();
  const modelo = (document.getElementById('inputGeminiModel') && document.getElementById('inputGeminiModel').value) || 'gemini-3.8-flash';
  if (!key) {
    mostrarToast('Cole sua chave da API Gemini antes de salvar.', 'warn');
    return;
  }
  btn.disabled = true; btn.textContent = 'Salvando...';

  chamarApi('salvarChaveGemini', { apiKey: key })
    .then(function(resKey) {
      APP_STATE.geminiConfigurada = Boolean(resKey && resKey.configurada);
      return chamarApi('salvarModeloGemini', { modelo: modelo });
    })
    .then(function(resMod) {
      APP_STATE.configuracoes['GEMINI_MODEL'] = resMod.modelo;
      salvarCacheLocal();
      document.getElementById('inputGeminiKey').value = '';
      document.getElementById('boxChaveGemini').style.display = 'none';
      atualizarStatusGeminiUI();
      btn.disabled = false; btn.textContent = 'Salvar chave';
      mostrarToast('Chave Gemini salva na nuvem! Não será pedida novamente.', 'success');
    })
    .catch(function(e) {
      btn.disabled = false; btn.textContent = 'Salvar chave';
      mostrarToast('Erro: ' + e.message, 'error');
    });
}

function preencherPromptCoach(texto) {
  document.getElementById('coachPergunta').value = texto;
}

function perguntarAoCoach() {
  const pergunta = document.getElementById('coachPergunta').value.trim();
  if (!pergunta) { mostrarToast('Informe uma solicitação'); return; }

  const btn = document.getElementById('btnPerguntarCoach');
  const modeloSel = (document.getElementById('inputGeminiModel') && document.getElementById('inputGeminiModel').value) || 'gemini-3.8-flash';
  btn.disabled = true; btn.textContent = 'Processando...';
  document.getElementById('coachThinkingBox').style.display = 'block';
  document.getElementById('coachResultadoBox').innerHTML = '';

  chamarApi('consultarCoachGemini', {
      instrumento: document.getElementById('coachInst').value,
      nivel: document.getElementById('coachNivel').value,
      modelo: modeloSel,
      pergunta: pergunta
    })
    .then(function(res) {
      ULTIMA_RESPOSTA_COACH = res;
      document.getElementById('coachThinkingBox').style.display = 'none';
      document.getElementById('coachResultadoBox').innerHTML =
        '<div class="coach-answer">' +
          '<div class="row-between" style="margin-bottom:8px;">' +
            '<span class="pill pill-accent">' + emojiInst(res.instrumento) + ' • ' + esc(res.nivel) + '</span>' +
            '<span class="pill">' + esc(res.categoria) + (res.bpm ? ' • ' + esc(res.bpm) + ' BPM' : '') + '</span>' +
          '</div>' +
          '<h3 style="margin-bottom:6px;">' + esc(res.titulo) + '</h3>' +
          '<p style="color:var(--accent);margin-bottom:10px;">' + esc(res.resumo) + '</p>' +
          '<p style="color:var(--text);margin-bottom:14px;">' + esc(res.conteudo) + '</p>' +
          '<button class="btn btn-ok" id="btnSalvarAulaCoach" onclick="salvarRespostaCoachNaBiblioteca()" style="width:100%;">Salvar na Biblioteca</button>' +
        '</div>';
      btn.disabled = false; btn.textContent = 'Enviar consulta';
    })
    .catch(function(e) {
      document.getElementById('coachThinkingBox').style.display = 'none';
      btn.disabled = false; btn.textContent = 'Enviar consulta';
      mostrarToast(e.message);
    });
}

function salvarRespostaCoachNaBiblioteca() {
  if (!ULTIMA_RESPOSTA_COACH) return;
  const btn = document.getElementById('btnSalvarAulaCoach');
  btn.disabled = true; btn.textContent = 'Salvando...';

  chamarApi('salvarAulaGemini', ULTIMA_RESPOSTA_COACH)
    .then(function(novaBiblioteca) {
      APP_STATE.biblioteca = novaBiblioteca;
      salvarCacheLocal();
      renderizarEstudos();
      renderizarDashboardEvolucao();
      btn.textContent = 'Salvo na Biblioteca';
      mostrarToast('Aula adicionada à Biblioteca');
    })
    .catch(function(e) {
      btn.disabled = false; btn.textContent = 'Salvar na Biblioteca';
      mostrarToast('Erro: ' + e.message);
    });
}

// ==================== AUDIOS DRIVE (FULL CRUD) ====================
function editarAudioSalvo(btn) {
  const id = btn.getAttribute('data-id');
  const a = (APP_STATE.audios || []).find(function(item) { return item['ID Áudio'] === id; });
  if (!a) return;

  document.getElementById('audIdEdit').value = a['ID Áudio'];
  document.getElementById('audTitulo').value = a['Título do Take'] || '';
  document.getElementById('audData').value = a['Data da Gravação'] || APP_STATE.dataIso;
  document.getElementById('audTipoVinculo').value = a['Tipo de Vínculo'] || 'Gravação Livre';
  document.getElementById('audRef').value = a['ID Referência'] || '';
  document.getElementById('audReflexao').value = a['Reflexão de Evolução'] || '';
  document.getElementById('audAnaliseIa').value = a['Análise Vocal IA'] || '';
  document.getElementById('audAnaliseIaField').style.display = 'block';

  const usados = String(a['Instrumentos Usados'] || '').split(',').map(function(s) { return s.trim(); });
  document.querySelectorAll('.aud-inst-check').forEach(function(cb) {
    cb.checked = usados.indexOf(cb.value) !== -1;
  });

  document.getElementById('audArquivo').required = false;
  document.getElementById('audArquivoField').style.display = 'none';
  document.getElementById('drawerAudio').classList.add('open');
  document.getElementById('btnToggleAudioDrawer').textContent = 'Fechar';
  document.getElementById('audioEditTag').style.display = 'inline-flex';
  document.getElementById('audioEditTag').textContent = 'Editando: ' + a['Título do Take'];
  document.getElementById('btnCancelarEdicaoAudio').style.display = 'inline-flex';
  document.getElementById('btnSalvarAudio').textContent = 'Atualizar gravação';
  document.getElementById('cardEditorAudio').scrollIntoView({ behavior: 'smooth' });
}

function cancelarEdicaoAudio() {
  document.getElementById('audIdEdit').value = '';
  document.getElementById('formAudio').reset();
  document.getElementById('audData').value = APP_STATE.dataIso;
  document.getElementById('audArquivo').required = true;
  document.getElementById('audArquivoField').style.display = 'block';
  document.getElementById('audAnaliseIaField').style.display = 'none';
  document.getElementById('audioEditTag').style.display = 'none';
  document.getElementById('btnCancelarEdicaoAudio').style.display = 'none';
  document.getElementById('btnSalvarAudio').textContent = 'Salvar registro da gravação';
  document.getElementById('drawerAudio').classList.remove('open');
  document.getElementById('btnToggleAudioDrawer').textContent = '+ Enviar áudio';
  descartarGravacaoAudio();
}

let AUDIO_RECORDER = null;
let AUDIO_REC_STREAM = null;
let AUDIO_REC_CHUNKS = [];
let AUDIO_REC_BLOB = null;
let AUDIO_REC_MIME = 'audio/webm';
let AUDIO_REC_URL = '';
let AUDIO_REC_INICIO_MS = 0;
let AUDIO_REC_TIMER_ID = null;
let AUDIO_REC_DURACAO_SEG = 0;

function formatarTimerRec(seg) {
  const m = Math.floor(seg / 60);
  const s = seg % 60;
  return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
}

function escolherMimeGravacao() {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidatos = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
  for (let i = 0; i < candidatos.length; i++) {
    if (typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(candidatos[i])) {
      return candidatos[i];
    }
  }
  return '';
}

function alternarGravacaoAudio() {
  if (AUDIO_RECORDER && AUDIO_RECORDER.state === 'recording') {
    pararGravacaoAudio();
  } else {
    iniciarGravacaoAudio();
  }
}

async function iniciarGravacaoAudio() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') {
    mostrarToast('Gravação direta não suportada neste navegador. Selecione um arquivo de áudio.');
    return;
  }

  descartarGravacaoAudio();
  const btn = document.getElementById('btnRecAudioToggle');
  const statusEl = document.getElementById('audRecStatus');
  const timerEl = document.getElementById('audRecTimer');

  try {
    AUDIO_REC_STREAM = await navigator.mediaDevices.getUserMedia({ audio: true });
    const mimeEscolhido = escolherMimeGravacao();
    AUDIO_REC_MIME = mimeEscolhido ? mimeEscolhido.split(';')[0] : 'audio/webm';
    AUDIO_REC_CHUNKS = [];
    AUDIO_RECORDER = mimeEscolhido
      ? new MediaRecorder(AUDIO_REC_STREAM, { mimeType: mimeEscolhido })
      : new MediaRecorder(AUDIO_REC_STREAM);

    AUDIO_RECORDER.ondataavailable = function(ev) {
      if (ev.data && ev.data.size > 0) AUDIO_REC_CHUNKS.push(ev.data);
    };

    AUDIO_RECORDER.onstop = function() {
      if (AUDIO_REC_TIMER_ID) { clearInterval(AUDIO_REC_TIMER_ID); AUDIO_REC_TIMER_ID = null; }
      if (AUDIO_REC_STREAM) {
        AUDIO_REC_STREAM.getTracks().forEach(function(t) { t.stop(); });
        AUDIO_REC_STREAM = null;
      }
      if (btn) {
        btn.textContent = '● Gravar take';
        btn.classList.remove('btn-danger');
        btn.classList.add('btn-primary');
      }
      if (timerEl) timerEl.classList.remove('recording');

      if (!AUDIO_REC_CHUNKS.length) return;
      AUDIO_REC_BLOB = new Blob(AUDIO_REC_CHUNKS, { type: AUDIO_REC_MIME });
      AUDIO_REC_URL = URL.createObjectURL(AUDIO_REC_BLOB);
      const prev = document.getElementById('audRecPreview');
      const acts = document.getElementById('audRecActions');
      if (prev) { prev.src = AUDIO_REC_URL; prev.style.display = 'block'; }
      if (acts) acts.style.display = 'block';
      if (statusEl) statusEl.textContent = 'Gravado (' + formatarTimerRec(AUDIO_REC_DURACAO_SEG) + ')';
      const fileInput = document.getElementById('audArquivo');
      if (fileInput) fileInput.value = '';
    };

    AUDIO_REC_INICIO_MS = Date.now();
    AUDIO_REC_DURACAO_SEG = 0;
    AUDIO_RECORDER.start(250);

    if (btn) {
      btn.textContent = '■ Parar gravação';
      btn.classList.remove('btn-primary');
      btn.classList.add('btn-danger');
    }
    if (statusEl) statusEl.textContent = 'Gravando...';
    if (timerEl) {
      timerEl.textContent = '00:00';
      timerEl.classList.add('recording');
    }

    AUDIO_REC_TIMER_ID = setInterval(function() {
      AUDIO_REC_DURACAO_SEG = Math.floor((Date.now() - AUDIO_REC_INICIO_MS) / 1000);
      if (timerEl) timerEl.textContent = formatarTimerRec(AUDIO_REC_DURACAO_SEG);
    }, 500);
  } catch (err) {
    mostrarToast('Permissão de microfone recusada: ' + (err && err.message ? err.message : 'erro'));
  }
}

function pararGravacaoAudio() {
  if (AUDIO_RECORDER && AUDIO_RECORDER.state === 'recording') {
    AUDIO_REC_DURACAO_SEG = Math.max(1, Math.floor((Date.now() - AUDIO_REC_INICIO_MS) / 1000));
    AUDIO_RECORDER.stop();
  }
}

function descartarGravacaoAudio() {
  if (AUDIO_RECORDER && AUDIO_RECORDER.state === 'recording') {
    AUDIO_REC_CHUNKS = [];
    AUDIO_RECORDER.stop();
  }
  if (AUDIO_REC_TIMER_ID) { clearInterval(AUDIO_REC_TIMER_ID); AUDIO_REC_TIMER_ID = null; }
  if (AUDIO_REC_STREAM) {
    AUDIO_REC_STREAM.getTracks().forEach(function(t) { t.stop(); });
    AUDIO_REC_STREAM = null;
  }
  if (AUDIO_REC_URL) {
    try { URL.revokeObjectURL(AUDIO_REC_URL); } catch (e) {}
    AUDIO_REC_URL = '';
  }
  AUDIO_REC_BLOB = null;
  AUDIO_REC_CHUNKS = [];
  AUDIO_REC_DURACAO_SEG = 0;
  const prev = document.getElementById('audRecPreview');
  const acts = document.getElementById('audRecActions');
  const timerEl = document.getElementById('audRecTimer');
  const statusEl = document.getElementById('audRecStatus');
  const btn = document.getElementById('btnRecAudioToggle');
  if (prev) { prev.pause(); prev.removeAttribute('src'); prev.style.display = 'none'; }
  if (acts) acts.style.display = 'none';
  if (timerEl) { timerEl.textContent = '00:00'; timerEl.classList.remove('recording'); }
  if (statusEl) statusEl.textContent = 'Pronto';
  if (btn) {
    btn.textContent = '● Gravar take';
    btn.classList.remove('btn-danger');
    btn.classList.add('btn-primary');
  }
}

function enviarAudioDrive(event) {
  event.preventDefault();
  const idEdit = document.getElementById('audIdEdit').value;
  const btn = document.getElementById('btnSalvarAudio');
  const instMarcados = Array.from(document.querySelectorAll('.aud-inst-check:checked')).map(function(c) { return c.value; });

  if (idEdit) {
    btn.disabled = true; btn.textContent = 'Salvando...';
    chamarApi('atualizarAudio', {
        idAudio: idEdit,
        data: document.getElementById('audData').value || APP_STATE.dataIso,
        titulo: document.getElementById('audTitulo').value.trim(),
        tipoVinculo: document.getElementById('audTipoVinculo').value,
        idReferencia: document.getElementById('audRef').value.trim(),
        instrumentos: instMarcados.join(', '),
        reflexao: document.getElementById('audReflexao').value.trim(),
        analiseIa: document.getElementById('audAnaliseIa').value.trim()
      })
      .then(function(listaAtualizada) {
        APP_STATE.audios = listaAtualizada;
        salvarCacheLocal();
        renderizarTimelineAudios();
        cancelarEdicaoAudio();
        btn.disabled = false;
        mostrarToast('Gravação atualizada');
      })
      .catch(function(err) {
        btn.disabled = false; btn.textContent = 'Atualizar gravação';
        mostrarToast('Erro: ' + err.message);
      });
    return;
  }

  const fileInput = document.getElementById('audArquivo').files[0];
  const fonteAudio = fileInput || AUDIO_REC_BLOB;
  if (!fonteAudio) {
    mostrarToast('Grave um take ou selecione um arquivo de áudio');
    return;
  }
  if (fonteAudio.size > 15 * 1024 * 1024) { mostrarToast('Arquivo excede o limite de 15 MB'); return; }

  const mimeEnvio = fileInput ? (fileInput.type || 'audio/mpeg') : (AUDIO_REC_MIME || 'audio/webm');
  const extPadrao = mimeEnvio.indexOf('mp4') !== -1 ? 'm4a' : (mimeEnvio.indexOf('ogg') !== -1 ? 'ogg' : 'webm');
  const nomeArquivo = fileInput ? fileInput.name : ('take-' + (APP_STATE.dataIso || 'hoje') + '-' + Date.now() + '.' + extPadrao);

  btn.disabled = true; btn.textContent = 'Enviando...';
  const reader = new FileReader();
  reader.onload = function(e) {
    const base64 = e.target.result.split(',')[1];
    chamarApi('uploadAudioDrive', {
        base64: base64,
        mimeType: mimeEnvio,
        fileName: nomeArquivo,
        duracao: (!fileInput && AUDIO_REC_DURACAO_SEG) ? String(AUDIO_REC_DURACAO_SEG) : '',
        data: document.getElementById('audData').value || APP_STATE.dataIso,
        titulo: document.getElementById('audTitulo').value.trim(),
        tipoVinculo: document.getElementById('audTipoVinculo').value,
        idReferencia: document.getElementById('audRef').value.trim(),
        instrumentos: instMarcados.join(', '),
        reflexao: document.getElementById('audReflexao').value.trim()
      })
      .then(function(listaAtualizada) {
        APP_STATE.audios = listaAtualizada;
        salvarCacheLocal();
        renderizarTimelineAudios();
        cancelarEdicaoAudio();
        btn.disabled = false;
        mostrarToast('Áudio enviado');
      })
      .catch(function(err) {
        btn.disabled = false; btn.textContent = 'Salvar registro da gravação';
        mostrarToast('Erro: ' + err.message);
      });
  };
  reader.readAsDataURL(fonteAudio);
}

async function excluirAudioSalvo(btn) {
  const id = btn.getAttribute('data-id');
  const ok = await confirmarAcao('Excluir esta gravação da linha do tempo?', 'Excluir gravação', 'Excluir');
  if (!ok) return;

  const snapshot = (APP_STATE.audios || []).slice();
  APP_STATE.audios = snapshot.filter(function(a) { return a['ID Áudio'] !== id; });
  renderizarTimelineAudios();
  mostrarToast('Gravação excluída', 'success');

  chamarApi('excluirAudio', { idAudio: id })
    .then(function(listaAtualizada) {
      APP_STATE.audios = listaAtualizada;
      salvarCacheLocal();
      renderizarTimelineAudios();
    })
    .catch(function(e) {
      APP_STATE.audios = snapshot;
      renderizarTimelineAudios();
      mostrarToast('Erro: ' + e.message, 'error');
    });
}

let AUDIO_PLAYER_ABERTO_ID = null;

function alternarPlayerAudio(btn) {
  const id = btn.getAttribute('data-id');
  AUDIO_PLAYER_ABERTO_ID = (AUDIO_PLAYER_ABERTO_ID === id) ? null : id;
  renderizarTimelineAudios();
}

function renderizarTimelineAudios() {
  const todos = APP_STATE.audios || [];
  document.getElementById('audioTotalBadge').textContent = todos.length + (todos.length === 1 ? ' gravação registrada' : ' gravações registradas');

  const filtro = document.getElementById('filtroAudioTipo').value || 'Todos';
  const lista = todos.filter(function(a) {
    return filtro === 'Todos' || a['Tipo de Vínculo'] === filtro;
  }).reverse();

  const container = document.getElementById('listaAudios');
  if (!lista.length) { container.innerHTML = '<p>Nenhuma gravação encontrada.</p>'; return; }

  container.innerHTML = lista.map(function(a) {
    const id = a['ID Áudio'];
    const fileId = a['Drive File ID'];
    const meta = [formatarDataBr(a['Data da Gravação']), a['Tipo de Vínculo'], a['ID Referência'], a['Instrumentos Usados']].filter(Boolean).join(' • ');
    const playerAberto = AUDIO_PLAYER_ABERTO_ID === id;
    const playerHtml = (fileId && playerAberto)
      ? '<iframe class="audio-frame" loading="lazy" src="https://drive.google.com/file/d/' + esc(fileId) + '/preview" allow="autoplay"></iframe>'
      : '';
    const hrefDrive = urlSegura(a['Link Drive']);

    return '<div class="lesson-card">' +
      '<div class="row-between" style="align-items:flex-start;">' +
        '<h3>' + esc(a['Título do Take']) + '</h3>' +
        '<div style="display:flex;gap:6px;">' +
          '<button type="button" class="btn btn-xs" data-id="' + esc(id) + '" onclick="editarAudioSalvo(this)">Editar</button>' +
          '<button type="button" class="btn btn-xs btn-danger" data-id="' + esc(id) + '" onclick="excluirAudioSalvo(this)">Excluir</button>' +
        '</div>' +
      '</div>' +
      '<p>' + esc(meta) + '</p>' +
      (a['Reflexão de Evolução'] ? '<p style="margin-top:6px;color:var(--text-soft);">' + esc(a['Reflexão de Evolução']) + '</p>' : '') +
      playerHtml +
      '<div class="row-wrap" style="margin-top:10px;">' +
        (fileId ? '<button type="button" class="btn btn-xs" data-id="' + esc(id) + '" onclick="alternarPlayerAudio(this)">' + (playerAberto ? 'Fechar player' : '▶ Ouvir take') + '</button>' : '') +
        (fileId ? '<button type="button" class="btn btn-primary btn-xs" data-id="' + esc(id) + '" onclick="solicitarAnaliseAudio(this)">' + (a['Análise Vocal IA'] ? 'Reanalisar voz (IA)' : 'Analisar voz (IA)') + '</button>' : '') +
        (hrefDrive ? '<a href="' + esc(hrefDrive) + '" target="_blank" rel="noopener noreferrer" class="btn btn-xs" style="text-decoration:none;">Abrir no Drive</a>' : '') +
      '</div>' +
      (a['Análise Vocal IA'] ? '<div class="ai-analysis-box"><div class="label" style="margin-bottom:6px;">Análise Vocal (IA)</div>' + esc(a['Análise Vocal IA']) + '</div>' : '') +
    '</div>';
  }).join('');
}

// ==================== BIBLIOTECA DE ESTUDOS (FULL CRUD + SVG) ====================
function selecionarInstrumentoEstudo(btn) {
  ESTUDO_INST_ATUAL = btn.getAttribute('data-inst');
  AULA_ABERTA_ID = null;
  renderizarEstudos();
}

function selecionarNivelEstudo(nivel) {
  ESTUDO_NIVEL_ATUAL = nivel;
  document.getElementById('btnNivelBasico').classList.toggle('active', nivel === 'Básico');
  document.getElementById('btnNivelIntermediario').classList.toggle('active', nivel === 'Intermediário');
  document.getElementById('btnNivelAvancado').classList.toggle('active', nivel === 'Avançado');
  renderizarEstudos();
}

function alternarModoGrausSvg() {
  MODO_SVG_GRAUS = !MODO_SVG_GRAUS;
  renderizarEstudos();
  if (STUDY_FS_ID) renderizarEstudoTelaCheia();
}

function editarAulaSalva(btn) {
  const id = btn.getAttribute('data-id');
  const a = (APP_STATE.biblioteca || []).find(function(item) { return item['ID Aula'] === id; });
  if (!a) return;

  document.getElementById('aulaIdEdit').value = a['ID Aula'];
  document.getElementById('aulaInst').value = a['Instrumento'] || 'Guitarra';
  document.getElementById('aulaNivel').value = a['Nível'] || 'Básico';
  document.getElementById('aulaCategoria').value = a['Categoria'] || '';
  document.getElementById('aulaBpm').value = a['BPM Sugerido'] || '';
  document.getElementById('aulaObrig').value = String(a['Obrigatório para Progresso']).toLowerCase() === 'sim' ? 'Sim' : 'Não';
  document.getElementById('aulaTitulo').value = a['Título'] || '';
  document.getElementById('aulaResumo').value = a['Resumo do Objetivo'] || '';
  document.getElementById('aulaConteudo').value = a['Conteúdo Texto'] || '';

  document.getElementById('drawerAula').classList.add('open');
  document.getElementById('btnToggleAulaDrawer').textContent = 'Fechar';
  document.getElementById('aulaEditTag').style.display = 'inline-flex';
  document.getElementById('aulaEditTag').textContent = 'Editando: ' + a['Título'];
  document.getElementById('btnCancelarEdicaoAula').style.display = 'inline-flex';
  document.getElementById('btnSalvarAula').textContent = 'Atualizar aula';
  document.getElementById('cardEditorAula').scrollIntoView({ behavior: 'smooth' });
}

function cancelarEdicaoAula() {
  document.getElementById('aulaIdEdit').value = '';
  document.getElementById('formAula').reset();
  document.getElementById('aulaEditTag').style.display = 'none';
  document.getElementById('btnCancelarEdicaoAula').style.display = 'none';
  document.getElementById('btnSalvarAula').textContent = 'Salvar aula';
  document.getElementById('drawerAula').classList.remove('open');
  document.getElementById('btnToggleAulaDrawer').textContent = '+ Nova aula';
}

function enviarAulaBiblioteca(event) {
  event.preventDefault();
  const btn = document.getElementById('btnSalvarAula');
  const idEdit = document.getElementById('aulaIdEdit').value;
  btn.disabled = true; btn.textContent = 'Salvando...';

  const payload = {
    idAula: idEdit,
    instrumento: document.getElementById('aulaInst').value,
    nivel: document.getElementById('aulaNivel').value,
    categoria: document.getElementById('aulaCategoria').value.trim(),
    bpm: document.getElementById('aulaBpm').value.trim(),
    obrigatorio: document.getElementById('aulaObrig').value,
    titulo: document.getElementById('aulaTitulo').value.trim(),
    resumo: document.getElementById('aulaResumo').value.trim(),
    conteudo: document.getElementById('aulaConteudo').value.trim()
  };

  chamarApi('salvarAulaBiblioteca', payload)
    .then(function(novaLista) {
      APP_STATE.biblioteca = novaLista;
      salvarCacheLocal();
      ESTUDO_INST_ATUAL = payload.instrumento;
      ESTUDO_NIVEL_ATUAL = payload.nivel;
      selecionarNivelEstudo(payload.nivel);
      renderizarDashboardEvolucao();
      cancelarEdicaoAula();
      btn.disabled = false;
      mostrarToast(idEdit ? 'Aula atualizada' : 'Aula criada');
    })
    .catch(function(e) {
      btn.disabled = false;
      btn.textContent = idEdit ? 'Atualizar aula' : 'Salvar aula';
      mostrarToast('Erro: ' + e.message);
    });
}

async function excluirAulaSalva(btn) {
  const id = btn.getAttribute('data-id');
  const ok = await confirmarAcao('Excluir esta aula da Biblioteca de Estudos?', 'Excluir aula', 'Excluir');
  if (!ok) return;

  const snapshot = (APP_STATE.biblioteca || []).slice();
  APP_STATE.biblioteca = snapshot.filter(function(a) { return a['ID Aula'] !== id; });
  renderizarEstudos();
  renderizarDashboardEvolucao();
  mostrarToast('Aula excluída', 'success');

  chamarApi('excluirAulaBiblioteca', { idAula: id })
    .then(function(novaLista) {
      APP_STATE.biblioteca = novaLista;
      salvarCacheLocal();
      renderizarEstudos();
      renderizarDashboardEvolucao();
    })
    .catch(function(e) {
      APP_STATE.biblioteca = snapshot;
      renderizarEstudos();
      renderizarDashboardEvolucao();
      mostrarToast('Erro: ' + e.message, 'error');
    });
}

function treinarAulaAgora(btn) {
  const bpm = Number(btn.getAttribute('data-bpm')) || 80;
  const titulo = btn.getAttribute('data-titulo') || 'Estudo';
  definirBpm(bpm);
  navegar('view-hoje', document.getElementById('navBtnHoje'));
  const painel = document.getElementById('painelPraticaAtiva');
  if (painel) painel.scrollIntoView({ behavior: 'smooth' });
  mostrarToast(titulo + ' • ' + bpm + ' BPM configurados no metrônomo');
}

function renderizarEstudos() {
  const ativos = obterListaInstrumentosAtivos(false).concat(['Teoria Musical']);
  if (ativos.indexOf(ESTUDO_INST_ATUAL) === -1 && ativos.length > 0) ESTUDO_INST_ATUAL = ativos[0];

  document.getElementById('estudosTotalBadge').textContent = (APP_STATE.biblioteca || []).length + ' aulas cadastradas';
  document.getElementById('sideCountEst').textContent = String((APP_STATE.biblioteca || []).length);

  document.getElementById('estudosInstrumentosBar').innerHTML = ativos.map(function(nome) {
    return '<button class="chip-btn ' + (nome === ESTUDO_INST_ATUAL ? 'active' : '') + '" data-inst="' + esc(nome) + '" onclick="selecionarInstrumentoEstudo(this)">' + emojiInst(nome) + '</button>';
  }).join('');

  const aulasInst = (APP_STATE.biblioteca || []).filter(function(a) { return a['Instrumento'] === ESTUDO_INST_ATUAL; });
  const obrigatoriasBasico = aulasInst.filter(function(a) {
    return a['Nível'] === 'Básico' && String(a['Obrigatório para Progresso']).toLowerCase() === 'sim';
  });
  const concluidasBasico = obrigatoriasBasico.filter(function(a) { return String(a['Concluído']).toLowerCase() === 'sim'; });
  const pendentesBasico = obrigatoriasBasico.length - concluidasBasico.length;

  const pctBasico = obrigatoriasBasico.length ? Math.round((concluidasBasico.length / obrigatoriasBasico.length) * 100) : 100;
  document.getElementById('estudosProgressoBox').innerHTML =
    '<div class="bar-header"><span>Progresso Básico (' + emojiInst(ESTUDO_INST_ATUAL) + ')</span><span>' + concluidasBasico.length + '/' + obrigatoriasBasico.length + ' (' + pctBasico + '%)</span></div>' +
    '<div class="bar-track"><div class="bar-fill" style="width:' + pctBasico + '%;background:var(--accent);"></div></div>';

  const avisoEl = document.getElementById('estudosAvisoPendencia');
  if (ESTUDO_NIVEL_ATUAL !== 'Básico' && pendentesBasico > 0) {
    const plural = pendentesBasico === 1 ? '1 aula obrigatória pendente' : pendentesBasico + ' aulas obrigatórias pendentes';
    avisoEl.innerHTML = '<div class="alert-warn">Nível acessível, mas há ' + plural + ' no nível Básico.</div>';
  } else { avisoEl.innerHTML = ''; }

  const aulasFiltradas = aulasInst
    .filter(function(a) { return a['Nível'] === ESTUDO_NIVEL_ATUAL; })
    .sort(function(a, b) { return (Number(a['Ordem do Bloco']) || 99) - (Number(b['Ordem do Bloco']) || 99); });

  const container = document.getElementById('estudosListaContainer');
  if (!aulasFiltradas.length) {
    container.innerHTML = '<p>Nenhuma aula cadastrada para ' + emojiInst(ESTUDO_INST_ATUAL) + ' no nível ' + esc(ESTUDO_NIVEL_ATUAL) + '.</p>';
    return;
  }

  container.innerHTML = aulasFiltradas.map(function(aula) {
    const id = aula['ID Aula'];
    const concluida = String(aula['Concluído']).toLowerCase() === 'sim';
    const aberta = AULA_ABERTA_ID === id;
    const cfgRes = resolverConfigExercicioAula(aula);
    const temSvg = Boolean(cfgRes);
    const htmlSvg = (aberta && temSvg) ? montarBlocoSvg(aula) : '';
    const origemTag = aula['Origem'] === 'Gemini' ? ' • IA' : '';
    const bpmSug = aula['BPM Sugerido'] ? ' • ' + aula['BPM Sugerido'] + ' BPM' : '';

    return '<div class="lesson-card ' + (concluida ? 'done' : '') + '">' +
      '<div class="row-between" style="align-items:flex-start;">' +
        '<div>' +
          '<span class="pill" style="margin-bottom:6px;">' + esc(aula['Categoria'] || 'Aula') + esc(bpmSug) + esc(origemTag) + '</span>' +
          '<h3>' + esc(aula['Título']) + '</h3>' +
          '<p>' + esc(aula['Resumo do Objetivo'] || '') + '</p>' +
        '</div>' +
      '</div>' +
      '<div class="row-wrap" style="margin-top:12px;">' +
        '<button class="btn btn-xs" data-id="' + esc(id) + '" onclick="alternarAbrirAula(this)">' + (aberta ? 'Fechar' : 'Abrir') + '</button>' +
        (temSvg ? '<button class="btn btn-primary btn-xs" onclick="abrirEstudoTelaCheia(\'' + esc(id) + '\')">⛶ Exercício Completo</button>' : '') +
        '<button class="btn btn-xs" data-bpm="' + esc(aula['BPM Sugerido'] || '80') + '" data-titulo="' + esc(aula['Título']) + '" onclick="treinarAulaAgora(this)">Metrônomo</button>' +
        '<button class="btn btn-xs ' + (concluida ? 'btn-ok' : '') + '" data-id="' + esc(id) + '" data-next="' + (!concluida) + '" onclick="marcarConclusaoAula(this)">' + (concluida ? '✓ Concluída' : 'Concluir') + '</button>' +
        '<button class="btn btn-xs" data-id="' + esc(id) + '" onclick="editarAulaSalva(this)">Editar</button>' +
        '<button class="btn btn-xs btn-danger" data-id="' + esc(id) + '" onclick="excluirAulaSalva(this)">Excluir</button>' +
      '</div>' +
      '<div class="lesson-body ' + (aberta ? 'open' : '') + '">' +
        '<p style="color:var(--text);white-space:pre-wrap;">' + esc(aula['Conteúdo Texto'] || '') + '</p>' +
        htmlSvg +
      '</div>' +
    '</div>';
  }).join('');
}

function alternarAbrirAula(btn) {
  const idAula = btn.getAttribute('data-id');
  AULA_ABERTA_ID = (AULA_ABERTA_ID === idAula) ? null : idAula;
  renderizarEstudos();
}

function marcarConclusaoAula(btn) {
  const idAula = btn.getAttribute('data-id');
  const novoEstado = btn.getAttribute('data-next') === 'true';
  const aula = (APP_STATE.biblioteca || []).find(function(a) { return a['ID Aula'] === idAula; });
  if (aula) {
    aula['Concluído'] = novoEstado ? 'Sim' : 'Não';
    aula['Data de Conclusão'] = novoEstado ? APP_STATE.dataIso : '';
    salvarCacheLocal();
    renderizarEstudos();
    renderizarRevisaoEspacada();
    renderizarDashboardEvolucao();
  }
  chamarApi('alternarConclusaoAula', { idAula: idAula, concluido: novoEstado })
    .then(function() { mostrarToast(novoEstado ? 'Aula concluída' : 'Aula reaberta'); })
    .catch(function(e) { mostrarToast('Erro: ' + e.message); });
}

function alterarTonalidadeAula(btn) {
  const idAula = btn.getAttribute('data-id');
  const nota = btn.getAttribute('data-nota');
  TONALIDADE_POR_AULA[idAula] = nota;
  limparDestaquesAula(idAula);
  renderizarEstudos();
  if (STUDY_FS_ID === idAula) renderizarEstudoTelaCheia();
}

const MODO_NOTACAO_POR_AULA = {};

function alterarModoNotacaoAula(idAula, modo) {
  MODO_NOTACAO_POR_AULA[idAula] = modo;
  renderizarEstudos();
  if (STUDY_FS_ID === idAula) renderizarEstudoTelaCheia();
}

function alterarPadraoAula(idAula, padrao) {
  PADRAO_POR_AULA[idAula] = padrao;
  limparDestaquesAula(idAula);
  renderizarEstudos();
  if (STUDY_FS_ID === idAula) renderizarEstudoTelaCheia();
}

function alterarDesenhoAula(idAula, desenhoIdx) {
  DESENHO_POR_AULA[idAula] = desenhoIdx;
  limparDestaquesAula(idAula);
  renderizarEstudos();
  if (STUDY_FS_ID === idAula) renderizarEstudoTelaCheia();
}

function obterExplicacaoExercicio(aula, cfg) {
  const id = String(aula['ID Aula'] || '');
  const titulo = String(aula['Título'] || '').toLowerCase();
  const cat = String(aula['Categoria'] || '').toLowerCase();

  if (id === 'GUI-B01' || titulo.indexOf('pentatônica menor') !== -1 || (titulo.indexOf('pentatônica') !== -1 && titulo.indexOf('maior') === -1)) {
    return {
      oque: 'A escala pentatônica menor tem 5 notas (1, b3, 4, 5, b7) e é a base de solos e riffs no rock, blues e pop. Ela se distribui em 5 desenhos conectados ao longo de todo o braço.',
      como: 'Use palhetada alternada (↓ ↑) tocando exatamente as casas destacadas em cada desenho. Domine o Desenho 1 subindo e descendo, depois explore os Desenhos 2 a 5 e os padrões em Tercinas e Grupos de 4.'
    };
  }
  if (titulo.indexOf('pentatônica maior') !== -1) {
    return {
      oque: 'A pentatônica maior (1, 2, 3, 5, 6) traz uma sonoridade aberta, melódica e alegre, muito usada em country, pop, MPB e rock clássico.',
      como: 'Pratique cada um dos 5 desenhos com palhetada alternada, destacando as notas amarelas (tônicas) como pontos de repouso.'
    };
  }
  if (id === 'GUI-B03' || titulo.indexOf('1-2-3-4') !== -1 || titulo.indexOf('palhetada alternada') !== -1) {
    return {
      oque: 'O exercício cromático 1-2-3-4 desenvolve independência dos 4 dedos da mão esquerda e sincronismo exato com a palhetada alternada (para baixo ↓ e para cima ↑).',
      como: 'Atribua um dedo para cada casa (indicador=1, médio=2, anelar=3, mínimo=4). Suba da 6ª até a 1ª corda e volte invertendo (4-3-2-1), sempre alternando ↓ ↑ sem levantar demais os dedos.'
    };
  }
  if (id === 'GUI-B04' || titulo.indexOf('hammer-on') !== -1 || titulo.indexOf('pull-off') !== -1) {
    return {
      oque: 'Hammer-on (H) é tocar uma nota mais aguda martelando o dedo no traste sem palhetar novamente; Pull-off (P) é puxar levemente a corda ao soltar o dedo para soar a nota mais grave.',
      como: 'Palhete apenas a primeira nota de cada par ligado por arco. Nas marcações H (amarelo), martele com firmeza; nas marcações P (azul), belisque a corda para manter o mesmo volume.'
    };
  }
  if (id === 'GUI-B06' || titulo.indexOf('bend') !== -1) {
    return {
      oque: 'Bend é empurrar (ou puxar) a corda verticalmente para subir a afinação em meio tom (b½ = som de 1 casa à frente) ou um tom inteiro (b1 = som de 2 casas à frente).',
      como: 'Use 2 ou 3 dedos juntos para apoiar a corda. Toque a nota de referência logo após o bend para treinar o ouvido e garantir afinação exata.'
    };
  }
  if (id === 'GUI-B02' || titulo.indexOf('power chord') !== -1) {
    return {
      oque: 'Power Chords (acordes de 5ª) combinam apenas tônica e quinta, gerando peso e clareza com distorção. Palm Mute (P.M.) abafa levemente as cordas junto à ponte para dar pegada percussiva.',
      como: 'Apoie a lateral da mão direita sobre os carrinhos da ponte nos tempos marcados com P.M. e solte a mão nos tempos abertos para criar contraste dinâmico.'
    };
  }
  if (id === 'GUI-B07' || titulo.indexOf('riff') !== -1) {
    return {
      oque: 'Riffs sincopados combinam acentos fora do tempo forte com abafamento (P.M.), ligaduras (H/P) e slides (/) para criar movimento e clareza sem ruído sobrando.',
      como: 'Mantenha o pulso firme no metrônomo e use a mão esquerda e a palma da direita para silenciar cordas vizinhas entre os ataques.'
    };
  }
  if (id === 'GUI-I01' || titulo.indexOf('blues') !== -1) {
    return {
      oque: 'A Escala Blues adiciona a "blue note" (b5 — quinta diminuta) à pentatônica menor, criando a tensão característica do blues e do rock.',
      como: 'Use a blue note como nota de passagem rápida entre a 4ª e a 5ª justa, sem repousar nela por muito tempo.'
    };
  }
  if (id === 'GUI-I02' || titulo.indexOf('2 desenhos') !== -1 || titulo.indexOf('conexão') !== -1) {
    return {
      oque: 'Conectar desenhos da pentatônica com slides (/) permite percorrer o braço horizontalmente em vez de ficar preso a uma única região.',
      como: 'Execute o slide (/) mantendo pressão firme na corda até chegar exatamente na casa de destino do Desenho 2, depois retorne com slide descendente (\\).'
    };
  }
  if (id === 'GUI-I03' || titulo.indexOf('escala maior') !== -1 || titulo.indexOf('jônio') !== -1) {
    return {
      oque: 'A Escala Maior (Jônio — 1, 2, 3, 4, 5, 6, 7) é a referência central da harmonia ocidental, de onde derivam acordes, intervalos e modos.',
      como: 'Pratique subindo e descendo com digitação consistente (3 notas por corda ou em posição), ouvindo a resolução natural da 7ª maior para a tônica.'
    };
  }
  if (id === 'GUI-I04' || titulo.indexOf('double stop') !== -1) {
    return {
      oque: 'Double Stops são duas notas tocadas juntas (geralmente em terças, quartas ou sextas), muito usados em blues, soul e rock clássico para dar corpo às frases.',
      como: 'Toque as duas cordas simultaneamente com palheta ou dedos, mantendo pressão equilibrada durante os slides (/).'
    };
  }
  if (id === 'GUI-I06' || titulo.indexOf('funk') !== -1) {
    return {
      oque: 'A levada funk combina acordes curtos (stabs) com notas fantasmas abafadas (X), mantendo a mão direita em pêndulo constante de semicolcheias.',
      como: 'Nunca pare o movimento de vai-e-vem da mão direita; alivie a pressão da mão esquerda sobre as cordas nos momentos marcados com X.'
    };
  }
  if (id === 'GUI-I07' || titulo.indexOf('dóric') !== -1) {
    return {
      oque: 'O Modo Dórico é uma escala menor com 6ª maior (1, 2, b3, 4, 5, 6, b7), trazendo um colorido sofisticado muito presente em funk, rock clássico e fusion.',
      como: 'Destaque a 6ª maior em contraste com a terça menor (b3) enquanto percorre os desenhos pelo braço.'
    };
  }
  if (titulo.indexOf('pestana') !== -1 || titulo.indexOf('caged') !== -1 || titulo.indexOf('tríade') !== -1 || titulo.indexOf('tétrade') !== -1 || cat.indexOf('acorde') !== -1 || cat.indexOf('harmonia') !== -1) {
    return {
      oque: 'Trabalha a formação e o mapeamento de acordes e arpejos no instrumento, fortalecendo a clareza de cada nota dentro da harmonia.',
      como: 'Toque primeiro o acorde cheio para ouvir a sonoridade global e, em seguida, arpeje nota por nota garantindo que nenhuma corda saia abafada.'
    };
  }
  if (titulo.indexOf('dedilhado') !== -1 || titulo.indexOf('travis') !== -1 || titulo.indexOf('p-i-m-a') !== -1) {
    return {
      oque: 'O dedilhado coordena o polegar (P) nos bordões com os dedos indicador, médio e anelar (I-M-A) nas cordas agudas para acompanhar com fluidez.',
      como: 'Mantenha o pulso relaxado e o polegar estável nos baixos enquanto os demais dedos arpejam com volume uniforme.'
    };
  }
  if (cfg && cfg.tipo === 'Partitura Bateria') {
    return {
      oque: 'Rudimentos e grooves de bateria desenvolvem controle de rebote, coordenação entre mão direita (R) e esquerda (L) e precisão de acentuação (>).',
      como: 'Comece lento com o metrônomo embutido, mantendo golpes não acentuados baixos e destacando claramente os acentos em amarelo (>).'
    };
  }
  return {
    oque: aula['Resumo do Objetivo'] || 'Exercício técnico para desenvolver precisão rítmica, coordenação e domínio do instrumento.',
    como: 'Acompanhe a tablatura/partitura nota a nota com o metrônomo embutido, começando em andamento confortável até tocar com limpeza.'
  };
}

// ==================== MOTOR COMPLETO DE EXERCÍCIOS (TAB, PARTITURA, DIAGRAMA E TÉCNICAS) ====================
function resolverConfigExercicioAula(aula) {
  if (!aula) return null;
  let cfg = null;
  if (aula['Dados SVG JSON']) {
    try { cfg = JSON.parse(aula['Dados SVG JSON']); } catch (e) { cfg = null; }
  }
  const inst = aula['Instrumento'] || 'Guitarra';
  const tipoOrig = aula['Tipo Visual SVG'] || 'Nenhum';
  const titulo = String(aula['Título'] || '').toLowerCase();
  const cat = String(aula['Categoria'] || '').toLowerCase();
  const id = String(aula['ID Aula'] || '');

  if (cfg && tipoOrig && tipoOrig !== 'Nenhum') {
    return Object.assign({}, cfg, { tipo: tipoOrig });
  }

  if (inst === 'Bateria') {
    if (titulo.indexOf('groove') !== -1 || titulo.indexOf('levada') !== -1 || titulo.indexOf('virada') !== -1 || titulo.indexOf('shuffle') !== -1 || titulo.indexOf('ghost') !== -1 || titulo.indexOf('bumbo') !== -1 || titulo.indexOf('chimbal') !== -1 || titulo.indexOf('single') !== -1 || titulo.indexOf('paradiddle') !== -1) {
      return {
        tipo: 'Partitura Bateria',
        label: aula['Título'],
        steps: ['R', 'L', 'R', 'L', 'R', 'L', 'R', 'L', 'R', 'L', 'R', 'L', 'R', 'L', 'R', 'L'],
        accents: [0, 4, 8, 12]
      };
    }
    return null;
  }

  if (inst === 'Kalimba' || (inst === 'Voz' && cat.indexOf('escala') === -1 && cat.indexOf('afinação') === -1 && titulo.indexOf('intervalo') === -1)) {
    return null;
  }

  if (cat.indexOf('produção') !== -1 || titulo.indexOf('garageband') !== -1 || titulo.indexOf('gravar') !== -1 || titulo.indexOf('capotraste') !== -1) {
    return null;
  }

  let tipo = 'Teclado Piano';
  if (inst === 'Guitarra') tipo = 'Braço Guitarra';
  else if (inst === 'Violão') tipo = 'Braço Violão';
  else if (inst === 'Baixo') tipo = 'Braço Baixo';
  else if (inst === 'Ukulele') tipo = 'Braço Ukulele';

  if (id === 'GUI-B03' || titulo.indexOf('1-2-3-4') !== -1 || titulo.indexOf('cromátic') !== -1 || titulo.indexOf('palhetada alternada') !== -1) {
    return { tipo: tipo, intervals: [0, 1, 2, 3], defaultRoot: 'F', label: 'Digitação 1-2-3-4 (Cromático)', preset: 'spider1234' };
  }
  if (id === 'GUI-B07' || titulo.indexOf('riff') !== -1) {
    return { tipo: tipo, intervals: [0, 3, 5, 7, 10], defaultRoot: 'E', label: 'Riff Sincopado', preset: 'riff_sincopado' };
  }
  if (titulo.indexOf('pentatônica maior') !== -1) {
    return { tipo: tipo, intervals: [0, 2, 4, 7, 9], defaultRoot: 'G', label: 'Pentatônica Maior' };
  }
  if (titulo.indexOf('pentatônica') !== -1) {
    return { tipo: tipo, intervals: [0, 3, 5, 7, 10], defaultRoot: 'A', label: 'Pentatônica Menor' };
  }
  if (titulo.indexOf('blues') !== -1) {
    return { tipo: tipo, intervals: [0, 3, 5, 6, 7, 10], defaultRoot: 'A', label: 'Escala Blues' };
  }
  if (titulo.indexOf('dóric') !== -1) {
    return { tipo: tipo, intervals: [0, 2, 3, 5, 7, 9, 10], defaultRoot: 'A', label: 'Modo Dórico' };
  }
  if (titulo.indexOf('escala maior') !== -1 || titulo.indexOf('polegar') !== -1 || titulo.indexOf('jônio') !== -1) {
    return { tipo: tipo, intervals: [0, 2, 4, 5, 7, 9, 11], defaultRoot: 'C', label: 'Escala Maior' };
  }
  if (titulo.indexOf('maj7') !== -1 || titulo.indexOf('sétima maior') !== -1) {
    return { tipo: tipo, intervals: [0, 4, 7, 11], defaultRoot: 'C', label: 'Acorde Maj7' };
  }
  if (titulo.indexOf('m7') !== -1 || titulo.indexOf('menores') !== -1 || titulo.indexOf('menor') !== -1) {
    return { tipo: tipo, intervals: [0, 3, 7, 10], defaultRoot: 'A', label: 'Acorde Menor (m7)' };
  }
  if (titulo.indexOf('sus') !== -1 || titulo.indexOf('add9') !== -1) {
    return { tipo: tipo, intervals: [0, 2, 5, 7], defaultRoot: 'D', label: 'Acordes Sus2 / Sus4' };
  }
  if (titulo.indexOf('walking') !== -1) {
    return { tipo: tipo, intervals: [0, 4, 7, 9, 10], defaultRoot: 'C', label: 'Walking Bass (4 tempos)', preset: 'walking_bass' };
  }
  if (titulo.indexOf('oitava') !== -1) {
    return { tipo: tipo, intervals: [0, 12], defaultRoot: 'E', label: 'Oitavas em Colcheias', preset: 'oitavas' };
  }
  if (titulo.indexOf('dedilhado') !== -1 || titulo.indexOf('p-i-m-a') !== -1 || titulo.indexOf('travis') !== -1 || titulo.indexOf('fingerstyle') !== -1 || titulo.indexOf('arpejo') !== -1) {
    return { tipo: tipo, intervals: [0, 4, 7], defaultRoot: 'C', label: aula['Título'], preset: 'arpejo_pima' };
  }
  return { tipo: tipo, intervals: [0, 4, 7], defaultRoot: 'C', label: aula['Título'] };
}

function gerarPadroesEscala(baseSteps, padrao) {
  if (!baseSteps || baseSteps.length < 4) return baseSteps || [];
  const asc = baseSteps.slice();
  const desc = baseSteps.slice().reverse();

  if (padrao === 'tercinas') {
    const out = [];
    for (let i = 0; i <= asc.length - 3; i++) {
      out.push(Object.assign({}, asc[i]), Object.assign({}, asc[i + 1]), Object.assign({}, asc[i + 2]));
    }
    for (let i = 0; i <= desc.length - 3; i++) {
      out.push(Object.assign({}, desc[i]), Object.assign({}, desc[i + 1]), Object.assign({}, desc[i + 2]));
    }
    return out;
  }
  if (padrao === 'grupos4') {
    const out = [];
    for (let i = 0; i <= asc.length - 4; i++) {
      out.push(Object.assign({}, asc[i]), Object.assign({}, asc[i + 1]), Object.assign({}, asc[i + 2]), Object.assign({}, asc[i + 3]));
    }
    for (let i = 0; i <= desc.length - 4; i++) {
      out.push(Object.assign({}, desc[i]), Object.assign({}, desc[i + 1]), Object.assign({}, desc[i + 2]), Object.assign({}, desc[i + 3]));
    }
    return out;
  }
  return asc.concat(desc);
}

function gerarBoxBracoEscala(afinacaoMidi, intervals, rootIdx, maxPerString, desenhoIdx) {
  const numCordas = afinacaoMidi.length;
  const lowOpenPc = afinacaoMidi[numCordas - 1] % 12;
  const shapeNum = Math.max(0, Math.min(4, Number(desenhoIdx) || 0));

  // Deslocamento do desenho ao longo do braço (os 5 desenhos conectados da Pentatônica / CAGED)
  const offsetsPorDesenho = intervals.length <= 5
    ? [0, intervals[1] || 3, intervals[2] || 5, intervals[3] || 7, intervals[4] || 10]
    : [0, 2, 5, 7, 10];
  const anchorPc = (rootIdx + (offsetsPorDesenho[shapeNum] || 0)) % 12;
  let startFret = (anchorPc - lowOpenPc + 12) % 12;
  // Mantém o desenho confortavelmente dentro das 15 casas
  if (startFret > 11) startFret -= 12;

  const minFret = Math.max(0, startFret - 1);
  const maxFret = Math.min(15, startFret + (intervals.length >= 7 ? 4 : 3));
  const notasSet = intervals.map(function(iv) { return (rootIdx + iv) % 12; });
  const limiteCorda = maxPerString || (intervals.length <= 5 ? 2 : 3);

  const asc = [];
  for (let c = numCordas - 1; c >= 0; c--) {
    let achadas = 0;
    const fInicio = (c === numCordas - 1) ? startFret : minFret;
    for (let f = fInicio; f <= maxFret; f++) {
      const midi = afinacaoMidi[c] + f;
      const pc = midi % 12;
      if (notasSet.indexOf(pc) !== -1) {
        if (asc.length && midi <= asc[asc.length - 1].midi) continue;
        asc.push({ s: c, f: f, midi: midi, root: pc === rootIdx });
        achadas++;
        if (achadas >= limiteCorda) break;
      }
    }
  }
  return { asc: asc, baseFret: startFret };
}

function construirExercicioMusical(aula, cfg, rootAtual, padrao) {
  const id = String(aula['ID Aula'] || '');
  const titulo = String(aula['Título'] || '').toLowerCase();
  const cat = String(aula['Categoria'] || '').toLowerCase();
  const inst = aula['Instrumento'] || 'Guitarra';
  const tipo = cfg.tipo || aula['Tipo Visual SVG'] || 'Teclado Piano';
  const rootIdx = Math.max(0, NOTAS_CROMATICAS.indexOf(rootAtual || cfg.defaultRoot || 'A'));
  const intervals = Array.isArray(cfg.intervals) ? cfg.intervals : [0, 4, 7];
  const desenhoAtual = DESENHO_POR_AULA[id] || 0;

  let afinacaoMidi = null;
  let nomesCordas = null;
  if (tipo === 'Braço Guitarra' || tipo === 'Braço Violão') {
    afinacaoMidi = [64, 59, 55, 50, 45, 40];
    nomesCordas = ['e', 'B', 'G', 'D', 'A', 'E'];
  } else if (tipo === 'Braço Ukulele') {
    afinacaoMidi = [69, 64, 60, 67];
    nomesCordas = ['A', 'E', 'C', 'G'];
  } else if (tipo === 'Braço Baixo') {
    afinacaoMidi = [43, 38, 33, 28];
    nomesCordas = ['G', 'D', 'A', 'E'];
  }

  const temTab = Boolean(afinacaoMidi);
  const lowOpenPc = temTab ? (afinacaoMidi[afinacaoMidi.length - 1] % 12) : 0;
  let baseFret = temTab ? ((rootIdx - lowOpenPc + 12) % 12) : 0;
  if (baseFret === 0 && (id === 'GUI-B04' || id === 'GUI-B06' || id === 'GUI-B03')) baseFret = 5;

  // 1. PALHETADA ALTERNADA E DIGITAÇÃO 1-2-3-4
  if (temTab && (cfg.preset === 'spider1234' || id === 'GUI-B03' || titulo.indexOf('1-2-3-4') !== -1)) {
    const startF = Math.max(1, Math.min(11, ((rootIdx - lowOpenPc + 12) % 12) || 1));
    const steps = [];
    let pIdx = 0;
    for (let c = afinacaoMidi.length - 1; c >= 0; c--) {
      for (let d = 0; d < 4; d++) {
        const f = startF + d;
        steps.push({ s: c, f: f, midi: afinacaoMidi[c] + f, pick: pIdx % 2 === 0 ? '↓' : '↑', root: d === 0 });
        pIdx++;
      }
    }
    for (let c = 0; c < afinacaoMidi.length; c++) {
      for (let d = 3; d >= 0; d--) {
        const f = startF + d;
        steps.push({ s: c, f: f, midi: afinacaoMidi[c] + f, pick: pIdx % 2 === 0 ? '↓' : '↑', root: d === 0 });
        pIdx++;
      }
    }
    return {
      afinacaoMidi: afinacaoMidi, nomesCordas: nomesCordas, steps: steps,
      beatsPerBar: 4, subdiv: 2, ehEscala: false, temPadroes: false, temDesenhos: false,
      notasDiagrama: [0, 1, 2, 3].map(function(d) { return (rootIdx + d) % 12; }),
      legenda: '↓ Palhetada para baixo • ↑ Palhetada para cima • Casas ' + startF + '–' + (startF + 3)
    };
  }

  // 2. HAMMER-ON E PULL-OFF LIMPOS
  if (temTab && (id === 'GUI-B04' || titulo.indexOf('hammer-on') !== -1 || titulo.indexOf('pull-off') !== -1)) {
    const f0 = baseFret > 9 ? 5 : baseFret;
    const pares = [
      [5, f0, f0 + 3], [4, f0, f0 + 2], [3, f0, f0 + 2],
      [2, f0, f0 + 2], [1, f0, f0 + 3], [0, f0, f0 + 3]
    ].filter(function(p) { return p[0] < afinacaoMidi.length; });
    const steps = [];
    pares.forEach(function(p) {
      const m1 = afinacaoMidi[p[0]] + p[1];
      const m2 = afinacaoMidi[p[0]] + p[2];
      steps.push({ s: p[0], f: p[1], midi: m1, root: (m1 % 12) === rootIdx });
      steps.push({ s: p[0], f: p[2], midi: m2, tech: 'H', slurFromPrev: true, root: (m2 % 12) === rootIdx });
    });
    pares.slice().reverse().forEach(function(p) {
      const m2 = afinacaoMidi[p[0]] + p[2];
      const m1 = afinacaoMidi[p[0]] + p[1];
      steps.push({ s: p[0], f: p[2], midi: m2, root: (m2 % 12) === rootIdx });
      steps.push({ s: p[0], f: p[1], midi: m1, tech: 'P', slurFromPrev: true, root: (m1 % 12) === rootIdx });
    });
    const trC1 = Math.min(2, afinacaoMidi.length - 1);
    const trC2 = Math.min(1, afinacaoMidi.length - 1);
    [[trC1, f0, f0 + 2], [trC2, f0, f0 + 3]].forEach(function(p) {
      const m1 = afinacaoMidi[p[0]] + p[1];
      const m2 = afinacaoMidi[p[0]] + p[2];
      steps.push({ s: p[0], f: p[1], midi: m1, root: (m1 % 12) === rootIdx });
      steps.push({ s: p[0], f: p[2], midi: m2, tech: 'H', slurFromPrev: true });
      steps.push({ s: p[0], f: p[1], midi: m1, tech: 'P', slurFromPrev: true });
      steps.push({ s: p[0], f: p[2], midi: m2, tech: 'H', slurFromPrev: true });
    });
    return {
      afinacaoMidi: afinacaoMidi, nomesCordas: nomesCordas, steps: steps,
      beatsPerBar: 4, subdiv: 2, ehEscala: false, temPadroes: false, temDesenhos: false,
      notasDiagrama: [0, 3, 5, 7, 10].map(function(iv) { return (rootIdx + iv) % 12; }),
      legenda: 'H = Hammer-on • P = Pull-off • Clique em qualquer nota para ouvir'
    };
  }

  // 3. BENDS DE MEIO TOM E UM TOM
  if (temTab && (id === 'GUI-B06' || titulo.indexOf('bend') !== -1)) {
    const f0 = baseFret > 9 ? 5 : Math.max(2, baseFret);
    const sG = Math.min(2, afinacaoMidi.length - 1);
    const sB = Math.min(1, afinacaoMidi.length - 1);
    const sE = 0;
    const steps = [
      { s: sG, f: f0 + 2, midi: afinacaoMidi[sG] + f0 + 2, tech: 'b½' },
      { s: sG, f: f0 + 3, midi: afinacaoMidi[sG] + f0 + 3 },
      { s: sG, f: f0 + 2, midi: afinacaoMidi[sG] + f0 + 2, tech: 'b½' },
      { s: sG, f: f0, midi: afinacaoMidi[sG] + f0, root: true },
      { s: sG, f: f0 + 2, midi: afinacaoMidi[sG] + f0 + 2, tech: 'b1' },
      { s: sG, f: f0 + 4, midi: afinacaoMidi[sG] + f0 + 4 },
      { s: sG, f: f0 + 2, midi: afinacaoMidi[sG] + f0 + 2, tech: 'b1' },
      { s: sB, f: f0, midi: afinacaoMidi[sB] + f0 },
      { s: sB, f: f0 + 3, midi: afinacaoMidi[sB] + f0 + 3, tech: 'b1' },
      { s: sB, f: f0 + 5, midi: afinacaoMidi[sB] + f0 + 5, root: true },
      { s: sB, f: f0 + 3, midi: afinacaoMidi[sB] + f0 + 3, tech: 'b1' },
      { s: sB, f: f0, midi: afinacaoMidi[sB] + f0 },
      { s: sG, f: f0 + 2, midi: afinacaoMidi[sG] + f0 + 2, tech: 'b1' },
      { s: sB, f: f0, midi: afinacaoMidi[sB] + f0 },
      { s: sE, f: f0, midi: afinacaoMidi[sE] + f0, root: true },
      { s: sE, f: f0 + 3, midi: afinacaoMidi[sE] + f0 + 3, tech: 'b1' }
    ];
    return {
      afinacaoMidi: afinacaoMidi, nomesCordas: nomesCordas, steps: steps,
      beatsPerBar: 4, subdiv: 1, ehEscala: false, temPadroes: false, temDesenhos: false,
      notasDiagrama: [0, 3, 5, 7, 10].map(function(iv) { return (rootIdx + iv) % 12; }),
      legenda: 'b½ = Bend de meio tom • b1 = Bend de 1 tom • Clique na nota para ouvir o bend'
    };
  }

  // 4. POWER CHORDS E PALM MUTE
  if (temTab && (id === 'GUI-B02' || titulo.indexOf('power chord') !== -1)) {
    const f0 = baseFret > 7 ? 0 : baseFret;
    const s6 = afinacaoMidi.length - 1;
    const s5 = Math.max(0, afinacaoMidi.length - 2);
    const s4 = Math.max(0, afinacaoMidi.length - 3);
    function mkPC(fret, pm) {
      const ch = [
        { s: s6, f: fret, midi: afinacaoMidi[s6] + fret },
        { s: s5, f: fret + 2, midi: afinacaoMidi[s5] + fret + 2 }
      ];
      if (afinacaoMidi.length >= 6) ch.push({ s: s4, f: fret + 2, midi: afinacaoMidi[s4] + fret + 2 });
      return { s: s6, f: fret, midi: ch[0].midi, chord: ch, pm: pm, root: fret === f0 };
    }
    const steps = [
      mkPC(f0, false), mkPC(f0, true), mkPC(f0, true), mkPC(f0 + 3, false),
      mkPC(f0 + 3, true), mkPC(f0 + 3, true), mkPC(f0 + 5, false), mkPC(f0 + 5, true),
      mkPC(f0 + 5, true), mkPC(f0 + 7, false), mkPC(f0 + 7, true), mkPC(f0 + 5, false),
      mkPC(f0 + 3, false), mkPC(f0, true), mkPC(f0, true), mkPC(f0, false)
    ];
    return {
      afinacaoMidi: afinacaoMidi, nomesCordas: nomesCordas, steps: steps,
      beatsPerBar: 4, subdiv: 2, ehEscala: false, temPadroes: false, temDesenhos: false,
      notasDiagrama: [0, 7].map(function(iv) { return (rootIdx + iv) % 12; }),
      legenda: 'P.M. = Palm Mute • Acordes empilhados: toque as cordas juntas'
    };
  }

  // 5. RIFFS SINCOPADOS
  if (temTab && (cfg.preset === 'riff_sincopado' || id === 'GUI-B07')) {
    const f0 = baseFret > 7 ? 0 : baseFret;
    const s6 = afinacaoMidi.length - 1;
    const s5 = Math.max(0, afinacaoMidi.length - 2);
    const steps = [
      { s: s6, f: f0, midi: afinacaoMidi[s6] + f0, root: true },
      { s: s6, f: f0, midi: afinacaoMidi[s6] + f0, pm: true },
      { s: s6, f: f0 + 3, midi: afinacaoMidi[s6] + f0 + 3 },
      { s: s5, f: f0, midi: afinacaoMidi[s5] + f0 },
      { s: s5, f: f0 + 2, midi: afinacaoMidi[s5] + f0 + 2, tech: 'H', slurFromPrev: true },
      { s: s6, f: f0, midi: afinacaoMidi[s6] + f0, pm: true },
      { s: s6, f: f0 + 3, midi: afinacaoMidi[s6] + f0 + 3 },
      { s: s6, f: f0 + 5, midi: afinacaoMidi[s6] + f0 + 5, tech: '/', slurFromPrev: true },
      { s: s6, f: f0, midi: afinacaoMidi[s6] + f0, root: true },
      { s: s6, f: f0, midi: afinacaoMidi[s6] + f0, pm: true },
      { s: s5, f: f0 + 2, midi: afinacaoMidi[s5] + f0 + 2 },
      { s: s5, f: f0, midi: afinacaoMidi[s5] + f0, tech: 'P', slurFromPrev: true },
      { s: s6, f: f0 + 3, midi: afinacaoMidi[s6] + f0 + 3 },
      { s: s6, f: f0, midi: afinacaoMidi[s6] + f0, pm: true },
      { s: s6, f: f0 + 3, midi: afinacaoMidi[s6] + f0 + 3 },
      { s: s6, f: f0, midi: afinacaoMidi[s6] + f0, root: true }
    ];
    return {
      afinacaoMidi: afinacaoMidi, nomesCordas: nomesCordas, steps: steps,
      beatsPerBar: 4, subdiv: 2, ehEscala: false, temPadroes: false, temDesenhos: false,
      notasDiagrama: [0, 3, 5, 7, 10].map(function(iv) { return (rootIdx + iv) % 12; }),
      legenda: 'P.M. = Palm Mute • H = Hammer-on • P = Pull-off • / = Slide'
    };
  }

  // 6. DOUBLE STOPS
  if (temTab && (id === 'GUI-I04' || titulo.indexOf('double stop') !== -1)) {
    const f0 = Math.max(2, Math.min(7, baseFret || 5));
    const sG = Math.min(2, afinacaoMidi.length - 1);
    const sB = Math.min(1, afinacaoMidi.length - 1);
    function mkDS(fG, fB, tech, slur) {
      return {
        s: sG, f: fG, midi: afinacaoMidi[sG] + fG,
        chord: [{ s: sG, f: fG, midi: afinacaoMidi[sG] + fG }, { s: sB, f: fB, midi: afinacaoMidi[sB] + fB }],
        tech: tech, slurFromPrev: slur
      };
    }
    const steps = [
      mkDS(f0, f0), mkDS(f0 + 2, f0 + 2, '/', true), mkDS(f0 + 2, f0 + 2), mkDS(f0, f0),
      mkDS(f0 + 2, f0 + 2), mkDS(f0 + 4, f0 + 3, '/', true), mkDS(f0 + 2, f0 + 2), mkDS(f0, f0),
      mkDS(f0, f0), mkDS(f0 + 2, f0 + 2, 'H', true), mkDS(f0 + 4, f0 + 3), mkDS(f0 + 2, f0 + 2),
      mkDS(f0, f0), mkDS(f0 + 2, f0 + 2, '/', true), mkDS(f0, f0), mkDS(f0, f0)
    ];
    return {
      afinacaoMidi: afinacaoMidi, nomesCordas: nomesCordas, steps: steps,
      beatsPerBar: 4, subdiv: 2, ehEscala: false, temPadroes: false, temDesenhos: false,
      notasDiagrama: intervals.map(function(iv) { return (rootIdx + iv) % 12; }),
      legenda: 'Double Stops: toque as 2 cordas simultaneamente • / = Slide duplo'
    };
  }

  // 7. LEVADA FUNK E NOTAS FANTASMAS
  if (temTab && (id === 'GUI-I06' || titulo.indexOf('funk') !== -1 || titulo.indexOf('notas fantasmas') !== -1)) {
    const f0 = Math.max(2, Math.min(7, baseFret || 5));
    const sE = 0, sB = 1, sG = 2;
    const stab = {
      s: sG, f: f0 + 2, midi: afinacaoMidi[sG] + f0 + 2,
      chord: [
        { s: sG, f: f0 + 2, midi: afinacaoMidi[sG] + f0 + 2 },
        { s: sB, f: f0 + 2, midi: afinacaoMidi[sB] + f0 + 2 },
        { s: sE, f: f0 + 2, midi: afinacaoMidi[sE] + f0 + 2 }
      ],
      root: true
    };
    const ghost = { s: sB, f: 'X', midi: 0, dead: true, tech: 'X' };
    const steps = [
      stab, ghost, ghost, stab, ghost, stab, ghost, ghost,
      stab, ghost, stab, ghost, ghost, stab, ghost, ghost
    ];
    return {
      afinacaoMidi: afinacaoMidi, nomesCordas: nomesCordas, steps: steps,
      beatsPerBar: 4, subdiv: 4, ehEscala: false, temPadroes: false, temDesenhos: false,
      notasDiagrama: intervals.map(function(iv) { return (rootIdx + iv) % 12; }),
      legenda: 'X = Nota fantasma abafada • Mão direita constante em semicolcheias'
    };
  }

  // 8. CONEXÃO DE 2 DESENHOS DA PENTATÔNICA
  if (temTab && (id === 'GUI-I02' || titulo.indexOf('2 desenhos') !== -1 || titulo.indexOf('conexão') !== -1)) {
    const f0 = baseFret > 7 ? 5 : baseFret;
    const asc = [
      { s: 5, f: f0 }, { s: 5, f: f0 + 3 },
      { s: 4, f: f0 }, { s: 4, f: f0 + 2 }, { s: 4, f: f0 + 5, tech: '/', slurFromPrev: true },
      { s: 3, f: f0 + 2 }, { s: 3, f: f0 + 5 },
      { s: 2, f: f0 + 2 }, { s: 2, f: f0 + 4 }, { s: 2, f: f0 + 7, tech: '/', slurFromPrev: true },
      { s: 1, f: f0 + 5 }, { s: 1, f: f0 + 8 },
      { s: 0, f: f0 + 5 }, { s: 0, f: f0 + 8 }
    ].filter(function(n) { return n.s < afinacaoMidi.length; }).map(function(n) {
      const m = afinacaoMidi[n.s] + n.f;
      return Object.assign({}, n, { midi: m, root: (m % 12) === rootIdx });
    });
    const desc = asc.slice().reverse().map(function(n, idx) {
      const cp = Object.assign({}, n);
      delete cp.tech; delete cp.slurFromPrev;
      if (idx === 4 || idx === 9) { cp.tech = '\\'; cp.slurFromPrev = true; }
      return cp;
    });
    return {
      afinacaoMidi: afinacaoMidi, nomesCordas: nomesCordas, steps: asc.concat(desc),
      beatsPerBar: 4, subdiv: 2, ehEscala: true, temPadroes: false, temDesenhos: false,
      notasDiagrama: [0, 3, 5, 7, 10].map(function(iv) { return (rootIdx + iv) % 12; }),
      legenda: '/ = Slide subindo para o Desenho 2 • \\ = Slide descendo de volta ao Desenho 1'
    };
  }

  // 9. ESCALAS COMPLETAS (com 5 desenhos no braço + 3 padrões rítmicos!)
  const ehEscala = cat.indexOf('escala') !== -1 || cat.indexOf('improviso') !== -1 || intervals.length >= 5 || titulo.indexOf('escala') !== -1 || titulo.indexOf('pentatônica') !== -1 || titulo.indexOf('dórico') !== -1;
  if (ehEscala) {
    if (temTab) {
      const maxPer = intervals.length <= 5 ? 2 : 3;
      const box = gerarBoxBracoEscala(afinacaoMidi, intervals, rootIdx, maxPer, desenhoAtual);
      const steps = gerarPadroesEscala(box.asc, padrao || 'asc_desc');
      return {
        afinacaoMidi: afinacaoMidi, nomesCordas: nomesCordas, steps: steps,
        beatsPerBar: (padrao === 'tercinas') ? 3 : 4,
        subdiv: (padrao === 'grupos4') ? 4 : ((padrao === 'tercinas') ? 3 : 2),
        ehEscala: true, temPadroes: true, temDesenhos: true, desenhoAtual: desenhoAtual,
        notasDiagrama: intervals.map(function(iv) { return (rootIdx + iv) % 12; }),
        legenda: 'Desenho ' + (desenhoAtual + 1) + ' de 5 isolado no braço • Clique em qualquer nota para ouvir o som MIDI'
      };
    } else {
      const baseMidi = 60 + rootIdx;
      const asc = [];
      intervals.forEach(function(iv) { asc.push({ s: null, f: null, midi: baseMidi + iv, root: iv === 0 }); });
      intervals.forEach(function(iv) { asc.push({ s: null, f: null, midi: baseMidi + 12 + iv, root: iv === 0 }); });
      asc.push({ s: null, f: null, midi: baseMidi + 24, root: true });
      const steps = gerarPadroesEscala(asc, padrao || 'asc_desc');
      return {
        afinacaoMidi: null, nomesCordas: null, steps: steps,
        beatsPerBar: (padrao === 'tercinas') ? 3 : 4,
        subdiv: (padrao === 'grupos4') ? 4 : ((padrao === 'tercinas') ? 3 : 2),
        ehEscala: true, temPadroes: true, temDesenhos: false,
        notasDiagrama: intervals.map(function(iv) { return (rootIdx + iv) % 12; }),
        legenda: 'Escala completa em 2 oitavas • Clique em qualquer nota ou tecla para ouvir'
      };
    }
  }

  // 10. ACORDES, ARPEJOS, DEDILHADOS, TRÍADES, PESTANAS
  if (temTab) {
    const notasAlvo = intervals.map(function(iv) { return (rootIdx + iv) % 12; });
    const fMin = Math.max(0, baseFret > 8 ? baseFret - 5 : baseFret);
    const fMax = fMin + 4;
    const voicing = [];
    for (let c = afinacaoMidi.length - 1; c >= 0; c--) {
      for (let f = fMin; f <= fMax; f++) {
        const m = afinacaoMidi[c] + f;
        if (notasAlvo.indexOf(m % 12) !== -1) {
          voicing.push({ s: c, f: f, midi: m, root: (m % 12) === rootIdx });
          break;
        }
      }
    }
    const steps = [];
    if (voicing.length) {
      steps.push({ s: voicing[0].s, f: voicing[0].f, midi: voicing[0].midi, chord: voicing, root: true });
      voicing.slice(0, 3).forEach(function(v) { steps.push(Object.assign({}, v)); });
      for (let i = 0; i < 4; i++) steps.push(Object.assign({}, voicing[i % voicing.length]));
      const rev = voicing.slice().reverse();
      for (let i = 0; i < 4; i++) steps.push(Object.assign({}, rev[i % rev.length]));
      steps.push(Object.assign({}, voicing[0]));
      steps.push(Object.assign({}, voicing[voicing.length - 1]));
      steps.push(Object.assign({}, voicing[Math.floor(voicing.length / 2)]));
      steps.push({ s: voicing[0].s, f: voicing[0].f, midi: voicing[0].midi, chord: voicing, root: true });
    }
    return {
      afinacaoMidi: afinacaoMidi, nomesCordas: nomesCordas, steps: steps,
      beatsPerBar: 4, subdiv: 2, ehEscala: false, temPadroes: false, temDesenhos: false,
      notasDiagrama: notasAlvo,
      legenda: 'Acorde montado + arpejo em 4 compassos • Apenas as casas deste exercício ficam destacadas'
    };
  } else {
    const baseMidi = (inst === 'Baixo' ? 48 : 60) + rootIdx;
    const voicing = intervals.map(function(iv) { return { s: null, f: null, midi: baseMidi + iv, root: iv === 0 }; });
    const voicingOct = voicing.concat([{ s: null, f: null, midi: baseMidi + 12, root: true }]);
    const steps = [];
    steps.push({ s: null, f: null, midi: baseMidi, chord: voicing, root: true });
    voicingOct.slice(0, 3).forEach(function(v) { steps.push(Object.assign({}, v)); });
    voicingOct.slice(0, 4).forEach(function(v) { steps.push(Object.assign({}, v)); });
    voicingOct.slice().reverse().slice(0, 4).forEach(function(v) { steps.push(Object.assign({}, v)); });
    steps.push(Object.assign({}, voicing[0]));
    steps.push(Object.assign({}, voicing[voicing.length - 1]));
    steps.push(Object.assign({}, voicing[Math.min(1, voicing.length - 1)]));
    steps.push({ s: null, f: null, midi: baseMidi, chord: voicing, root: true });
    return {
      afinacaoMidi: null, nomesCordas: null, steps: steps,
      beatsPerBar: 4, subdiv: 2, ehEscala: false, temPadroes: false, temDesenhos: false,
      notasDiagrama: intervals.map(function(iv) { return (rootIdx + iv) % 12; }),
      legenda: 'Acorde + arpejo em 4 compassos • Clique em qualquer nota ou tecla para ouvir'
    };
  }
}

function extrairPosicoesExercicio(ex) {
  const mapa = {};
  (ex && ex.steps ? ex.steps : []).forEach(function(st) {
    if (Array.isArray(st.chord) && st.chord.length) {
      st.chord.forEach(function(cn) {
        if (cn.s !== null && cn.s !== undefined && cn.f !== null && cn.f !== undefined) {
          mapa[cn.s + '-' + cn.f] = true;
        }
      });
    } else if (st.s !== null && st.s !== undefined && st.f !== null && st.f !== undefined && !st.dead) {
      mapa[st.s + '-' + st.f] = true;
    }
  });
  return mapa;
}

function montarBlocoSvg(aula, emTelaCheia) {
  const cfg = resolverConfigExercicioAula(aula);
  if (!cfg) return '';

  const id = aula['ID Aula'];
  const tipo = cfg.tipo;
  const instrumento = aula['Instrumento'] || 'Piano';
  const explicacao = obterExplicacaoExercicio(aula, cfg);
  const explainHtml =
    '<div class="study-explain-box">' +
      '<div><strong>O que é:</strong> ' + esc(explicacao.oque) + '</div>' +
      '<div><strong>Como praticar:</strong> ' + esc(explicacao.como) + '</div>' +
    '</div>';

  // Partitura rítmica de Bateria
  if (tipo === 'Partitura Bateria' && Array.isArray(cfg.steps)) {
    const svgBat = desenharPartituraBateriaSvg(cfg.steps, cfg.accents || [], emTelaCheia);
    if (emTelaCheia) {
      return '<div class="study-fs-card" data-aula-id="' + esc(id) + '">' +
        explainHtml +
        '<div class="study-fs-card-title"><span>🥁 Partitura Rítmica — ' + esc(cfg.label || aula['Título']) + '</span></div>' +
        svgBat +
        '<div class="study-legend-bar"><span>Amarelo: Acento (&gt;)</span><span>l/r: Flam/Drag</span><span>Clique em qualquer nota para ouvir</span></div>' +
      '</div>';
    }
    const tocandoBat = LESSON_PLAYING_ID === id;
    return '<div class="svg-box" data-aula-id="' + esc(id) + '">' +
      explainHtml +
      '<div class="row-between" style="margin-bottom:10px;flex-wrap:wrap;">' +
        '<strong style="font-size:13px;color:var(--accent);">🥁 Partitura Rítmica — ' + esc(cfg.label || aula['Título']) + '</strong>' +
        '<div class="row-wrap">' +
          '<button type="button" class="btn btn-xs" onclick="abrirEstudoTelaCheia(\'' + esc(id) + '\')">⛶ Tela Cheia</button>' +
          '<button type="button" class="btn btn-primary btn-xs btn-ouvir-aula" data-aula-btn="' + esc(id) + '" onclick="alternarOuvirAulaInline(\'' + esc(id) + '\')">' + (tocandoBat ? '⏹ Parar' : '🔊 Ouvir') + '</button>' +
        '</div>' +
      '</div>' +
      svgBat +
      '<p style="font-size:11px;margin-top:8px;">Amarelo: Acento (&gt;) • Clique em qualquer nota para ouvir • Verde ao tocar</p>' +
    '</div>';
  }

  const rootAtual = TONALIDADE_POR_AULA[id] || cfg.defaultRoot || 'A';
  const rootIndex = Math.max(0, NOTAS_CROMATICAS.indexOf(rootAtual));
  const padraoAtual = PADRAO_POR_AULA[id] || 'asc_desc';
  const desenhoAtual = DESENHO_POR_AULA[id] || 0;
  const ex = construirExercicioMusical(aula, cfg, rootAtual, padraoAtual);
  const notasAlvo = ex.notasDiagrama || (cfg.intervals || [0, 4, 7]).map(function(i) { return (rootIndex + i) % 12; });
  const posicoesExercicio = extrairPosicoesExercicio(ex);

  const botoesTom = NOTAS_CROMATICAS.map(function(nota) {
    return '<button class="key-btn ' + (nota === rootAtual ? 'active' : '') + '" data-id="' + esc(id) + '" data-nota="' + esc(nota) + '" onclick="alterarTonalidadeAula(this)">' + esc(nota) + '</button>';
  }).join('');

  const desenhosHtml = ex.temDesenhos
    ? '<div class="row-wrap" style="margin-bottom:8px;">' +
        '<span style="font-size:11.5px;color:var(--muted);font-weight:700;">Desenho no braço:</span>' +
        [0, 1, 2, 3, 4].map(function(dIdx) {
          return '<button type="button" class="btn btn-xs ' + (desenhoAtual === dIdx ? 'btn-primary' : '') + '" onclick="alterarDesenhoAula(\'' + esc(id) + '\',' + dIdx + ')">Desenho ' + (dIdx + 1) + '</button>';
        }).join('') +
      '</div>'
    : '';

  const padroesHtml = ex.temPadroes
    ? '<div class="row-wrap" style="margin-bottom:8px;">' +
        '<span style="font-size:11.5px;color:var(--muted);font-weight:700;">Padrão:</span>' +
        '<button type="button" class="btn btn-xs ' + (padraoAtual === 'asc_desc' ? 'btn-primary' : '') + '" onclick="alterarPadraoAula(\'' + esc(id) + '\',\'asc_desc\')">1. Subindo/Descendo</button>' +
        '<button type="button" class="btn btn-xs ' + (padraoAtual === 'tercinas' ? 'btn-primary' : '') + '" onclick="alterarPadraoAula(\'' + esc(id) + '\',\'tercinas\')">2. Tercinas (3)</button>' +
        '<button type="button" class="btn btn-xs ' + (padraoAtual === 'grupos4' ? 'btn-primary' : '') + '" onclick="alterarPadraoAula(\'' + esc(id) + '\',\'grupos4\')">3. Grupos de 4</button>' +
      '</div>'
    : '';

  let svgDiagrama = '';
  if (ex.afinacaoMidi) {
    svgDiagrama = desenharBracoSvg(ex.afinacaoMidi, ex.nomesCordas, notasAlvo, rootIndex, instrumento, posicoesExercicio);
  } else if (tipo === 'Teclado Piano') {
    svgDiagrama = desenharPianoSvg(notasAlvo, rootIndex, instrumento);
  }

  const temTab = Boolean(ex.afinacaoMidi);
  const modo = MODO_NOTACAO_POR_AULA[id] || 'todos';
  const tabsHtml =
    '<div class="notation-tabs">' +
      '<button type="button" class="btn btn-xs ' + (modo === 'todos' ? 'btn-primary' : '') + '" onclick="alterarModoNotacaoAula(\'' + esc(id) + '\',\'todos\')">Todos</button>' +
      (svgDiagrama ? '<button type="button" class="btn btn-xs ' + (modo === 'diagrama' ? 'btn-primary' : '') + '" onclick="alterarModoNotacaoAula(\'' + esc(id) + '\',\'diagrama\')">Diagrama</button>' : '') +
      (temTab ? '<button type="button" class="btn btn-xs ' + (modo === 'tab' ? 'btn-primary' : '') + '" onclick="alterarModoNotacaoAula(\'' + esc(id) + '\',\'tab\')">Tablatura</button>' : '') +
      '<button type="button" class="btn btn-xs ' + (modo === 'partitura' ? 'btn-primary' : '') + '" onclick="alterarModoNotacaoAula(\'' + esc(id) + '\',\'partitura\')">Partitura</button>' +
    '</div>';

  const svgTab = temTab ? desenharTablaturaSvg(ex, instrumento, emTelaCheia) : '';
  const svgPart = desenharPartituraSvg(ex, rootIndex, instrumento, emTelaCheia);

  if (emTelaCheia) {
    let cardsFs = explainHtml;
    if (svgDiagrama && (modo === 'todos' || modo === 'diagrama')) {
      cardsFs += '<div class="study-fs-card" data-aula-id="' + esc(id) + '">' +
        '<div class="study-fs-card-title"><span>🎸 Diagrama (' + esc(instrumento) + ') — Tom: ' + esc(rootAtual) + (ex.temDesenhos ? ' • Desenho ' + (desenhoAtual + 1) + '/5' : '') + '</span><span style="font-size:11px;color:var(--muted);text-transform:none;">Notas do exercício isoladas • Toque para ouvir</span></div>' +
        svgDiagrama +
      '</div>';
    }
    if (temTab && (modo === 'todos' || modo === 'tab')) {
      cardsFs += '<div class="study-fs-card" data-aula-id="' + esc(id) + '">' +
        '<div class="study-fs-card-title"><span>📑 Tablatura Completa (' + Math.ceil(ex.steps.length / (ex.beatsPerBar || 4)) + ' compassos)</span><span style="font-size:11px;color:var(--muted);text-transform:none;">Toque em qualquer nota para ouvir</span></div>' +
        svgTab +
        '<div class="study-legend-bar"><span>' + esc(ex.legenda || '') + '</span></div>' +
      '</div>';
    }
    if (modo === 'todos' || modo === 'partitura') {
      cardsFs += '<div class="study-fs-card" data-aula-id="' + esc(id) + '">' +
        '<div class="study-fs-card-title"><span>🎼 Partitura Completa (' + (instrumento === 'Baixo' ? 'Clave de Fá' : 'Clave de Sol') + ')</span><span style="font-size:11px;color:var(--muted);text-transform:none;">Toque em qualquer nota para ouvir</span></div>' +
        svgPart +
      '</div>';
    }
    return {
      controlsHtml: '<div class="key-bar">' + botoesTom + '</div>' + desenhosHtml + '<div class="row-between" style="flex-wrap:wrap;gap:8px;">' + tabsHtml + '<button type="button" class="btn btn-xs" onclick="alternarModoGrausSvg()">' + (MODO_SVG_GRAUS ? 'Exibir Notas' : 'Exibir Graus') + '</button></div>',
      patternHtml: padroesHtml,
      bodyHtml: cardsFs
    };
  }

  let corpoHtml = '';
  if (svgDiagrama && (modo === 'todos' || modo === 'diagrama')) {
    corpoHtml += '<div class="notation-section" style="margin-top:0;padding-top:0;border-top:none;">' +
      '<div class="notation-section-title">Diagrama (' + esc(instrumento) + (ex.temDesenhos ? ' • Desenho ' + (desenhoAtual + 1) + '/5' : '') + ')</div>' +
      svgDiagrama +
    '</div>';
  }
  if (temTab && (modo === 'todos' || modo === 'tab')) {
    corpoHtml += '<div class="notation-section">' +
      '<div class="notation-section-title">Tablatura Completa (' + Math.ceil(ex.steps.length / (ex.beatsPerBar || 4)) + ' compassos)</div>' +
      svgTab +
    '</div>';
  }
  if (modo === 'todos' || modo === 'partitura') {
    corpoHtml += '<div class="notation-section">' +
      '<div class="notation-section-title">Partitura (' + (instrumento === 'Baixo' ? 'Clave de Fá' : 'Clave de Sol') + ')</div>' +
      svgPart +
    '</div>';
  }

  const tocandoAgora = LESSON_PLAYING_ID === id;
  return '<div class="svg-box" data-aula-id="' + esc(id) + '">' +
    explainHtml +
    '<div class="row-between" style="margin-bottom:10px;flex-wrap:wrap;">' +
      '<strong style="font-size:13px;color:var(--accent);">' + esc(cfg.label || aula['Título']) + ' em ' + esc(rootAtual) + '</strong>' +
      '<div class="row-wrap">' +
        '<button type="button" class="btn btn-xs" onclick="alternarModoGrausSvg()">' + (MODO_SVG_GRAUS ? 'Notas' : 'Graus') + '</button>' +
        '<button type="button" class="btn btn-xs" onclick="abrirEstudoTelaCheia(\'' + esc(id) + '\')">⛶ Tela Cheia</button>' +
        '<button type="button" class="btn btn-primary btn-xs btn-ouvir-aula" data-aula-btn="' + esc(id) + '" onclick="alternarOuvirAulaInline(\'' + esc(id) + '\')">' + (tocandoAgora ? '⏹ Parar' : '🔊 Ouvir') + '</button>' +
      '</div>' +
    '</div>' +
    '<div class="key-bar">' + botoesTom + '</div>' +
    desenhosHtml +
    padroesHtml +
    tabsHtml +
    corpoHtml +
    '<p style="font-size:11px;margin-top:8px;">' + esc(ex.legenda || 'Clique em qualquer nota para ouvir o som MIDI • Amarelo: Tônica • Verde: Nota tocando agora') + '</p>' +
  '</div>';
}

function abrirEstudoTelaCheia(idAula) {
  const aula = (APP_STATE.biblioteca || []).find(function(a) { return a['ID Aula'] === idAula; });
  if (!aula) return;
  pararMetroEstudoFs();
  pararExercicioAula();
  STUDY_FS_ID = idAula;
  STUDY_FS_BPM = Math.max(40, Math.min(220, Number(aula['BPM Sugerido']) || 80));
  STUDY_FS_PLAYING = false;
  renderizarEstudoTelaCheia();
  document.getElementById('estudoFullscreenOverlay').classList.add('open');
}

function fecharEstudoTelaCheia() {
  pararMetroEstudoFs();
  pararExercicioAula(STUDY_FS_ID);
  STUDY_FS_ID = '';
  document.getElementById('estudoFullscreenOverlay').classList.remove('open');
}

function renderizarEstudoTelaCheia() {
  if (!STUDY_FS_ID) return;
  const aula = (APP_STATE.biblioteca || []).find(function(a) { return a['ID Aula'] === STUDY_FS_ID; });
  if (!aula) return;

  document.getElementById('studyFsBadge').textContent = (aula['Instrumento'] || 'Estudo') + ' • ' + (aula['Nível'] || '');
  document.getElementById('studyFsTitle').textContent = aula['Título'] || 'Exercício';
  document.getElementById('studyFsSub').textContent = aula['Resumo do Objetivo'] || '';
  document.getElementById('studyFsBpmVal').textContent = STUDY_FS_BPM + ' BPM';
  document.getElementById('btnStudyFsPlay').textContent = (LESSON_PLAYING_ID === STUDY_FS_ID) ? '⏹ Parar' : '▶ Tocar';
  document.getElementById('btnStudyFsLoop').textContent = STUDY_FS_LOOP ? '🔁 Loop: On' : '🔁 Loop: Off';
  document.getElementById('btnStudyFsLoop').classList.toggle('btn-primary', STUDY_FS_LOOP);

  const res = montarBlocoSvg(aula, true);
  const ctrl = document.getElementById('studyFsControls');
  const patBar = document.getElementById('studyFsPatternBar');
  const body = document.getElementById('studyFsBody');

  if (typeof res === 'string') {
    ctrl.innerHTML = '';
    patBar.style.display = 'none';
    body.innerHTML = res;
  } else if (res) {
    ctrl.innerHTML = res.controlsHtml || '';
    if (res.patternHtml) {
      patBar.innerHTML = res.patternHtml;
      patBar.style.display = 'flex';
    } else {
      patBar.style.display = 'none';
    }
    body.innerHTML = res.bodyHtml || '';
  }
}

function alternarPlayEstudoTelaCheia() {
  if (!STUDY_FS_ID) return;
  if (LESSON_PLAYING_ID === STUDY_FS_ID || STUDY_FS_PLAYING) {
    pararExercicioAula(STUDY_FS_ID);
  } else {
    ouvirDiagramaAula(STUDY_FS_ID, { bpm: STUDY_FS_BPM, loop: STUDY_FS_LOOP });
  }
}

function alternarLoopEstudoTelaCheia() {
  STUDY_FS_LOOP = !STUDY_FS_LOOP;
  const btn = document.getElementById('btnStudyFsLoop');
  if (btn) {
    btn.textContent = STUDY_FS_LOOP ? '🔁 Loop: On' : '🔁 Loop: Off';
    btn.classList.toggle('btn-primary', STUDY_FS_LOOP);
  }
}

function ajustarBpmEstudoFs(delta) {
  STUDY_FS_BPM = Math.max(40, Math.min(220, STUDY_FS_BPM + delta));
  const el = document.getElementById('studyFsBpmVal');
  if (el) el.textContent = STUDY_FS_BPM + ' BPM';
  if (STUDY_FS_METRO_ID) {
    pararMetroEstudoFs();
    alternarMetroEstudoFs();
  }
  if (LESSON_PLAYING_ID === STUDY_FS_ID && STUDY_FS_ID) {
    ouvirDiagramaAula(STUDY_FS_ID, { bpm: STUDY_FS_BPM, loop: STUDY_FS_LOOP });
  }
}

function rotuloNotaSvg(notaIdx, rootIndex) {
  if (!MODO_SVG_GRAUS) return NOTAS_CROMATICAS[notaIdx];
  const dist = (notaIdx - rootIndex + 12) % 12;
  return NOMES_GRAUS[dist];
}

function desenharBracoSvg(afinacaoMidi, nomesCordas, notasAlvo, rootIndex, instrumento, posicoesExercicio) {
  const numCordas = afinacaoMidi.length;
  const numCasas = 15;
  const w = 720;
  const h = numCordas * 28 + 42;
  const startX = 44;
  const boardH = (numCordas - 1) * 28;
  const fretW = (w - startX - 16) / numCasas;
  const instEsc = esc(instrumento || 'Guitarra');
  const temIsolamento = posicoesExercicio && Object.keys(posicoesExercicio).length > 0;

  let s = '<svg viewBox="0 0 ' + w + ' ' + h + '" width="100%" style="min-width:560px;display:block;">';
  s += '<rect x="' + startX + '" y="16" width="' + (w - startX - 16) + '" height="' + boardH + '" fill="#18181b" rx="4"/>';

  [3, 5, 7, 9, 15].forEach(function(f) {
    const mx = startX + f * fretW - fretW / 2;
    s += '<circle cx="' + mx + '" cy="' + (16 + boardH / 2) + '" r="4.5" fill="rgba(255,255,255,0.14)"/>';
  });
  const mx12 = startX + 12 * fretW - fretW / 2;
  s += '<circle cx="' + mx12 + '" cy="' + (16 + boardH * 0.28) + '" r="4" fill="rgba(255,255,255,0.18)"/>';
  s += '<circle cx="' + mx12 + '" cy="' + (16 + boardH * 0.72) + '" r="4" fill="rgba(255,255,255,0.18)"/>';

  for (let f = 0; f <= numCasas; f++) {
    const x = startX + f * fretW;
    const sw = f === 0 ? 4.5 : 1.5;
    const cor = f === 0 ? '#facc15' : '#3f3f46';
    s += '<line x1="' + x + '" y1="16" x2="' + x + '" y2="' + (16 + boardH) + '" stroke="' + cor + '" stroke-width="' + sw + '"/>';
    if (f > 0) s += '<text x="' + (x - fretW / 2) + '" y="' + (h - 6) + '" fill="#a1a1aa" font-size="10.5" text-anchor="middle">' + f + '</text>';
  }

  for (let c = 0; c < numCordas; c++) {
    const y = 16 + c * 28;
    s += '<line x1="' + startX + '" y1="' + y + '" x2="' + (w - 16) + '" y2="' + y + '" stroke="#71717a" stroke-width="' + (1.2 + c * 0.26) + '"/>';
    s += '<text x="16" y="' + (y + 4) + '" fill="#d4d4d8" font-size="12" font-weight="700" text-anchor="middle">' + nomesCordas[c] + '</text>';

    for (let f = 0; f <= numCasas; f++) {
      const midiReal = afinacaoMidi[c] + f;
      const notaIdx = midiReal % 12;
      const keyExact = c + '-' + f;
      const noExercicio = temIsolamento ? Boolean(posicoesExercicio[keyExact]) : (notasAlvo.indexOf(notaIdx) !== -1);
      const naEscala = notasAlvo.indexOf(notaIdx) !== -1;

      if (noExercicio) {
        const cx = f === 0 ? startX - 13 : startX + f * fretW - fretW / 2;
        const ehRoot = notaIdx === rootIndex;
        const fill = ehRoot ? '#facc15' : '#f4f4f5';
        s += '<g class="svg-note-clickable" data-midi-exact="' + keyExact + '" onclick="clicarNotaExercicioSvg(this,' + midiReal + ',\'' + instEsc + '\')">';
        s += '<circle cx="' + cx + '" cy="' + y + '" r="10.5" fill="' + fill + '"/>';
        s += '<text x="' + cx + '" y="' + (y + 3.5) + '" fill="#09090b" font-size="9.5" font-weight="800" text-anchor="middle">' + rotuloNotaSvg(notaIdx, rootIndex) + '</text>';
        s += '</g>';
      } else if (temIsolamento && naEscala) {
        // Notas da escala fora do desenho/exercício atual ficam apenas como referência sutil (e nunca acendem no play)
        const cx = f === 0 ? startX - 13 : startX + f * fretW - fretW / 2;
        s += '<g class="svg-note-clickable" opacity="0.22" onclick="clicarNotaExercicioSvg(this,' + midiReal + ',\'' + instEsc + '\')">';
        s += '<circle cx="' + cx + '" cy="' + y + '" r="8" fill="#52525b"/>';
        s += '<text x="' + cx + '" y="' + (y + 3) + '" fill="#e4e4e7" font-size="8" font-weight="700" text-anchor="middle">' + rotuloNotaSvg(notaIdx, rootIndex) + '</text>';
        s += '</g>';
      }
    }
  }
  s += '</svg>';
  return s;
}

function desenharTablaturaSvg(ex, instrumento, emTelaCheia) {
  const afinacaoMidi = ex.afinacaoMidi;
  const nomesCordas = ex.nomesCordas;
  const steps = ex.steps || [];
  const beatsPerBar = ex.beatsPerBar || 4;
  const numCordas = afinacaoMidi.length;
  const instEsc = esc(instrumento || 'Guitarra');
  const mobile = typeof window !== 'undefined' && window.innerWidth < 620;
  const barsPerSys = emTelaCheia ? (mobile ? 2 : 4) : (mobile ? 2 : 3);
  const stepsPerSys = barsPerSys * beatsPerBar;
  const numSystems = Math.max(1, Math.ceil(steps.length / stepsPerSys));

  const startX = 56;
  const lineGap = 19;
  const sysTopPad = 32;
  const sysBottomPad = 24;
  const sysHeight = sysTopPad + (numCordas - 1) * lineGap + sysBottomPad;
  const stepW = emTelaCheia ? 44 : 40;
  const w = startX + stepsPerSys * stepW + 24;
  const totalH = numSystems * sysHeight + 8;

  let s = '<svg viewBox="0 0 ' + w + ' ' + totalH + '" width="100%" style="min-width:' + Math.min(w, 340) + 'px;display:block;">';

  for (let sys = 0; sys < numSystems; sys++) {
    const baseY = sys * sysHeight + sysTopPad;
    const firstIdx = sys * stepsPerSys;
    const sysSteps = steps.slice(firstIdx, firstIdx + stepsPerSys);
    const barNumStart = sys * barsPerSys + 1;
    const endX = startX + Math.max(beatsPerBar, sysSteps.length) * stepW + 10;

    // Número do compasso no canto superior esquerdo
    s += '<text x="' + startX + '" y="' + (baseY - 14) + '" fill="#a1a1aa" font-size="10" font-weight="700">' + barNumStart + '</text>';

    // Rótulo TAB + linhas das cordas
    const midY = baseY + ((numCordas - 1) * lineGap) / 2;
    s += '<text x="18" y="' + (midY - 10) + '" fill="#facc15" font-size="11" font-weight="800" text-anchor="middle">T</text>';
    s += '<text x="18" y="' + (midY + 3) + '" fill="#facc15" font-size="11" font-weight="800" text-anchor="middle">A</text>';
    s += '<text x="18" y="' + (midY + 16) + '" fill="#facc15" font-size="11" font-weight="800" text-anchor="middle">B</text>';

    for (let c = 0; c < numCordas; c++) {
      const y = baseY + c * lineGap;
      s += '<line x1="' + startX + '" y1="' + y + '" x2="' + endX + '" y2="' + y + '" stroke="#52525b" stroke-width="1.1"/>';
      s += '<text x="40" y="' + (y + 3.5) + '" fill="#a1a1aa" font-size="10" font-weight="700" text-anchor="middle">' + nomesCordas[c] + '</text>';
    }

    // Barra inicial e barras de compasso
    const bottomLineY = baseY + (numCordas - 1) * lineGap;
    s += '<line x1="' + startX + '" y1="' + baseY + '" x2="' + startX + '" y2="' + bottomLineY + '" stroke="#a1a1aa" stroke-width="1.8"/>';
    const barsThisSys = Math.ceil(sysSteps.length / beatsPerBar);
    for (let b = 1; b <= barsThisSys; b++) {
      const bx = startX + b * beatsPerBar * stepW;
      const ehUltima = (sys === numSystems - 1 && b === barsThisSys);
      s += '<line x1="' + bx + '" y1="' + baseY + '" x2="' + bx + '" y2="' + bottomLineY + '" stroke="' + (ehUltima ? '#facc15' : '#71717a') + '" stroke-width="' + (ehUltima ? '2.4' : '1.2') + '"/>';
      if (ehUltima) {
        s += '<line x1="' + (bx - 4) + '" y1="' + baseY + '" x2="' + (bx - 4) + '" y2="' + bottomLineY + '" stroke="#facc15" stroke-width="1"/>';
      }
    }

    // Notas do sistema
    sysSteps.forEach(function(st, localIdx) {
      const gIdx = firstIdx + localIdx;
      const cx = startX + localIdx * stepW + stepW * 0.5;
      const prevCx = startX + (localIdx - 1) * stepW + stepW * 0.5;

      // Indicador P.M. ou Palhetada ↓ ↑ acima da pauta
      if (st.pm) {
        s += '<text x="' + cx + '" y="' + (baseY - 12) + '" fill="#a1a1aa" font-size="9" font-weight="700" text-anchor="middle">P.M.</text>';
      } else if (st.pick) {
        s += '<text x="' + cx + '" y="' + (baseY - 11) + '" fill="#38bdf8" font-size="11" font-weight="800" text-anchor="middle">' + st.pick + '</text>';
      }

      // Arco de Hammer-on / Pull-off ou linha de Slide conectando à nota anterior
      if (st.slurFromPrev && localIdx > 0 && st.s !== null && st.s !== undefined) {
        const cy = baseY + st.s * lineGap;
        if (st.tech === 'H' || st.tech === 'P') {
          const arcY = cy - 15;
          const corArc = st.tech === 'H' ? '#facc15' : '#38bdf8';
          s += '<path d="M' + (prevCx + 4) + ' ' + (cy - 7) + ' Q' + ((prevCx + cx) / 2) + ' ' + (arcY - 8) + ' ' + (cx - 4) + ' ' + (cy - 7) + '" fill="none" stroke="' + corArc + '" stroke-width="1.5"/>';
          s += '<text x="' + ((prevCx + cx) / 2) + '" y="' + (arcY - 5) + '" fill="' + corArc + '" font-size="9.5" font-weight="900" text-anchor="middle">' + st.tech + '</text>';
        } else if (st.tech === '/' || st.tech === '\\') {
          const y1 = st.tech === '/' ? (cy + 5) : (cy - 5);
          const y2 = st.tech === '/' ? (cy - 5) : (cy + 5);
          s += '<line x1="' + (prevCx + 11) + '" y1="' + y1 + '" x2="' + (cx - 11) + '" y2="' + y2 + '" stroke="#facc15" stroke-width="1.6"/>';
        }
      }

      // Seta de Bend (b½ ou b1)
      if (st.tech === 'b½' || st.tech === 'b1') {
        const cy = baseY + st.s * lineGap;
        s += '<path d="M' + (cx + 10) + ' ' + cy + ' Q' + (cx + 17) + ' ' + cy + ' ' + (cx + 17) + ' ' + (cy - 14) + '" fill="none" stroke="#f59e0b" stroke-width="1.6"/>';
        s += '<polygon points="' + (cx + 17) + ',' + (cy - 17) + ' ' + (cx + 14) + ',' + (cy - 11) + ' ' + (cx + 20) + ',' + (cy - 11) + '" fill="#f59e0b"/>';
        s += '<text x="' + (cx + 17) + '" y="' + (cy - 19) + '" fill="#f59e0b" font-size="9" font-weight="800" text-anchor="middle">' + (st.tech === 'b½' ? '½' : '1') + '</text>';
      }

      // Haste rítmica abaixo da TAB (como na Penta.webp)
      s += '<line x1="' + cx + '" y1="' + (bottomLineY + 3) + '" x2="' + cx + '" y2="' + (bottomLineY + 15) + '" stroke="#52525b" stroke-width="1.2"/>';

      // Nota simples, nota morta (X) ou acorde empilhado
      const midiList = Array.isArray(st.chord) && st.chord.length
        ? st.chord.map(function(n) { return n.midi; }).join(',')
        : String(st.midi || 0);
      const techArg = st.tech ? esc(st.tech) : '';
      const pc = st.midi ? ((st.midi % 12) + 12) % 12 : -1;

      s += '<g class="svg-note-clickable" data-step-idx="' + gIdx + '" data-midi-pc="' + pc + '" onclick="clicarNotaExercicioSvg(this,\'' + midiList + '\',\'' + instEsc + '\',\'' + techArg + '\')">';
      if (Array.isArray(st.chord) && st.chord.length) {
        st.chord.forEach(function(cn) {
          const cy = baseY + cn.s * lineGap;
          s += '<rect x="' + (cx - 10) + '" y="' + (cy - 8) + '" width="20" height="16" rx="4" fill="' + (st.root ? '#facc15' : '#27272a') + '" stroke="' + (st.root ? '#facc15' : '#71717a') + '" stroke-width="1.1"/>';
          s += '<text x="' + cx + '" y="' + (cy + 3.5) + '" fill="' + (st.root ? '#09090b' : '#f4f4f5') + '" font-size="10.5" font-weight="800" text-anchor="middle">' + cn.f + '</text>';
        });
      } else {
        const cy = baseY + (st.s || 0) * lineGap;
        const txtFret = st.dead ? 'X' : String(st.f);
        s += '<rect x="' + (cx - 10) + '" y="' + (cy - 8) + '" width="20" height="16" rx="4" fill="' + (st.root ? '#facc15' : '#27272a') + '" stroke="' + (st.root ? '#facc15' : '#71717a') + '" stroke-width="1.1"/>';
        s += '<text x="' + cx + '" y="' + (cy + 3.5) + '" fill="' + (st.root ? '#09090b' : '#f4f4f5') + '" font-size="10.5" font-weight="800" text-anchor="middle">' + txtFret + '</text>';
      }
      s += '</g>';
    });
  }

  s += '</svg>';
  return s;
}

function desenharPartituraSvg(ex, rootIndex, instrumento, emTelaCheia) {
  const steps = ex.steps || [];
  const beatsPerBar = ex.beatsPerBar || 4;
  const ehBaixo = instrumento === 'Baixo';
  const instEsc = esc(instrumento || 'Piano');
  const mobile = typeof window !== 'undefined' && window.innerWidth < 620;
  const barsPerSys = emTelaCheia ? (mobile ? 2 : 4) : (mobile ? 2 : 3);
  const stepsPerSys = barsPerSys * beatsPerBar;
  const numSystems = Math.max(1, Math.ceil(steps.length / stepsPerSys));

  const startX = 56;
  const lineGap = 9;
  const sysHeight = 114;
  const stepW = emTelaCheia ? 44 : 40;
  const w = startX + stepsPerSys * stepW + 24;
  const totalH = numSystems * sysHeight + 8;

  const diatonicaPorPc = [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6];
  const sustenidoPorPc = [false, true, false, true, false, false, true, false, true, false, true, false];
  // Guitarra/Violão soam uma oitava abaixo do escrito na Clave de Sol (+12 na notação)
  const shiftNotacao = (instrumento === 'Guitarra' || instrumento === 'Violão') ? 12 : 0;
  const refDiat = ehBaixo ? 22 : 34;

  function midiParaY(midi, topLineY) {
    const mNot = midi + shiftNotacao;
    const pc = ((mNot % 12) + 12) % 12;
    const oct = Math.floor(mNot / 12) - 1;
    const diat = oct * 7 + diatonicaPorPc[pc];
    const midLineY = topLineY + 2 * lineGap;
    return {
      cy: Math.max(topLineY - 18, Math.min(topLineY + 54, midLineY - (diat - refDiat) * (lineGap / 2))),
      pc: pc,
      sharp: sustenidoPorPc[pc]
    };
  }

  let s = '<svg viewBox="0 0 ' + w + ' ' + totalH + '" width="100%" style="min-width:' + Math.min(w, 340) + 'px;display:block;">';

  for (let sys = 0; sys < numSystems; sys++) {
    const topLineY = sys * sysHeight + 30;
    const midLineY = topLineY + 2 * lineGap;
    const bottomLineY = topLineY + 4 * lineGap;
    const firstIdx = sys * stepsPerSys;
    const sysSteps = steps.slice(firstIdx, firstIdx + stepsPerSys);
    const endX = startX + Math.max(beatsPerBar, sysSteps.length) * stepW + 10;

    for (let l = 0; l < 5; l++) {
      const y = topLineY + l * lineGap;
      s += '<line x1="14" y1="' + y + '" x2="' + endX + '" y2="' + y + '" stroke="#52525b" stroke-width="1"/>';
    }
    s += '<text x="22" y="' + (ehBaixo ? (topLineY + 27) : (topLineY + 31)) + '" fill="#facc15" font-size="' + (ehBaixo ? 28 : 34) + '" font-family="serif">' + (ehBaixo ? '𝄢' : '𝄞') + '</text>';
    s += '<text x="' + startX + '" y="' + (topLineY - 12) + '" fill="#a1a1aa" font-size="9.5" font-weight="700">' + (sys * barsPerSys + 1) + '</text>';

    const barsThisSys = Math.ceil(sysSteps.length / beatsPerBar);
    for (let b = 1; b <= barsThisSys; b++) {
      const bx = startX + b * beatsPerBar * stepW;
      const ehUltima = (sys === numSystems - 1 && b === barsThisSys);
      s += '<line x1="' + bx + '" y1="' + topLineY + '" x2="' + bx + '" y2="' + bottomLineY + '" stroke="' + (ehUltima ? '#facc15' : '#71717a') + '" stroke-width="' + (ehUltima ? '2.4' : '1.1') + '"/>';
    }

    sysSteps.forEach(function(st, localIdx) {
      const gIdx = firstIdx + localIdx;
      const cx = startX + localIdx * stepW + stepW * 0.5;
      const prevCx = startX + (localIdx - 1) * stepW + stepW * 0.5;
      const midiList = Array.isArray(st.chord) && st.chord.length
        ? st.chord.map(function(n) { return n.midi; }).join(',')
        : String(st.midi || 0);
      const techArg = st.tech ? esc(st.tech) : '';

      if (st.dead) {
        s += '<g class="svg-note-clickable" data-step-idx="' + gIdx + '" onclick="clicarNotaExercicioSvg(this,\'0\',\'' + instEsc + '\',\'X\')">';
        s += '<text x="' + cx + '" y="' + (midLineY + 4) + '" fill="#a1a1aa" font-size="13" font-weight="800" text-anchor="middle">×</text>';
        s += '</g>';
        return;
      }

      const notasRender = (Array.isArray(st.chord) && st.chord.length)
        ? st.chord.map(function(n) { return n.midi; })
        : [st.midi];
      const posList = notasRender.map(function(m) { return midiParaY(m, topLineY); });
      const mainPos = posList[0];
      const fill = st.root ? '#facc15' : '#f4f4f5';

      // Slur H / P na partitura
      if (st.slurFromPrev && localIdx > 0 && (st.tech === 'H' || st.tech === 'P')) {
        const corArc = st.tech === 'H' ? '#facc15' : '#38bdf8';
        const arcY = Math.min(mainPos.cy, topLineY) - 10;
        s += '<path d="M' + prevCx + ' ' + (arcY + 4) + ' Q' + ((prevCx + cx) / 2) + ' ' + (arcY - 8) + ' ' + cx + ' ' + (arcY + 4) + '" fill="none" stroke="' + corArc + '" stroke-width="1.4"/>';
        s += '<text x="' + ((prevCx + cx) / 2) + '" y="' + (arcY - 6) + '" fill="' + corArc + '" font-size="9" font-weight="900" text-anchor="middle">' + st.tech + '</text>';
      } else if (st.tech === 'b½' || st.tech === 'b1') {
        s += '<text x="' + (cx + 12) + '" y="' + (mainPos.cy - 8) + '" fill="#f59e0b" font-size="9.5" font-weight="800" text-anchor="middle">↑' + (st.tech === 'b½' ? '½' : '1') + '</text>';
      }

      s += '<g class="svg-note-clickable" data-step-idx="' + gIdx + '" data-midi-pc="' + mainPos.pc + '" onclick="clicarNotaExercicioSvg(this,\'' + midiList + '\',\'' + instEsc + '\',\'' + techArg + '\')">';
      posList.forEach(function(pos) {
        if (pos.cy >= topLineY + 5 * lineGap) {
          for (let ly = topLineY + 5 * lineGap; ly <= pos.cy + 1; ly += lineGap) {
            s += '<line x1="' + (cx - 10) + '" y1="' + ly + '" x2="' + (cx + 10) + '" y2="' + ly + '" stroke="#71717a" stroke-width="1"/>';
          }
        } else if (pos.cy <= topLineY - lineGap) {
          for (let ly = topLineY - lineGap; ly >= pos.cy - 1; ly -= lineGap) {
            s += '<line x1="' + (cx - 10) + '" y1="' + ly + '" x2="' + (cx + 10) + '" y2="' + ly + '" stroke="#71717a" stroke-width="1"/>';
          }
        }
        if (pos.sharp) {
          s += '<text x="' + (cx - 12) + '" y="' + (pos.cy + 3.5) + '" fill="#a1a1aa" font-size="11" font-weight="700">#</text>';
        }
        s += '<ellipse cx="' + cx + '" cy="' + pos.cy + '" rx="5.8" ry="4.2" fill="' + fill + '" transform="rotate(-18 ' + cx + ' ' + pos.cy + ')"/>';
      });
      const hasteCima = mainPos.cy >= midLineY;
      s += '<line x1="' + (hasteCima ? cx + 5 : cx - 5) + '" y1="' + mainPos.cy + '" x2="' + (hasteCima ? cx + 5 : cx - 5) + '" y2="' + (hasteCima ? mainPos.cy - 23 : mainPos.cy + 23) + '" stroke="' + fill + '" stroke-width="1.5"/>';
      s += '<text x="' + cx + '" y="' + (topLineY + 69) + '" fill="#a1a1aa" font-size="9" font-weight="700" text-anchor="middle">' + NOTAS_CROMATICAS[mainPos.pc] + '</text>';
      s += '</g>';
    });
  }

  s += '</svg>';
  return s;
}

function desenharPartituraBateriaSvg(steps, accents, emTelaCheia) {
  const stepW = emTelaCheia ? 48 : 42;
  const startX = 48;
  const w = Math.max(360, startX + steps.length * stepW + 20);
  const h = 112;
  const topLineY = 26;
  const lineGap = 10;
  const snareY = topLineY + 1.5 * lineGap;

  let s = '<svg viewBox="0 0 ' + w + ' ' + h + '" width="100%" style="min-width:340px;display:block;">';
  for (let l = 0; l < 5; l++) {
    const y = topLineY + l * lineGap;
    s += '<line x1="14" y1="' + y + '" x2="' + (w - 14) + '" y2="' + y + '" stroke="#52525b" stroke-width="1.1"/>';
  }
  s += '<rect x="22" y="34" width="3.5" height="24" fill="#facc15" rx="1"/>';
  s += '<rect x="29" y="34" width="3.5" height="24" fill="#facc15" rx="1"/>';

  steps.forEach(function(step, idx) {
    const txt = String(step);
    const isAcc = accents.indexOf(idx) !== -1;
    const cx = startX + 18 + idx * stepW;
    const fill = isAcc ? '#facc15' : '#f4f4f5';
    const grace = txt.startsWith('ll') || txt.startsWith('rr') ? 2 : (txt.startsWith('l') || txt.startsWith('r') ? 1 : 0);
    const techDrum = grace === 2 ? 'drag' : (grace === 1 ? 'flam' : (isAcc ? 'accent' : ''));

    if (idx > 0 && idx % 4 === 0) {
      s += '<line x1="' + (cx - stepW / 2) + '" y1="' + topLineY + '" x2="' + (cx - stepW / 2) + '" y2="' + (topLineY + 4 * lineGap) + '" stroke="#71717a" stroke-width="1"/>';
    }

    s += '<g class="svg-note-clickable" data-step-idx="' + idx + '" onclick="clicarNotaExercicioSvg(this,0,\'Bateria\',\'' + techDrum + '\',\'snare\')">';
    if (grace > 0) {
      for (let g = 0; g < grace; g++) {
        const gx = cx - 12 - g * 7;
        s += '<circle cx="' + gx + '" cy="' + (snareY + 2) + '" r="3" fill="#a1a1aa"/>';
        s += '<line x1="' + (gx + 2.5) + '" y1="' + (snareY + 2) + '" x2="' + (gx + 2.5) + '" y2="' + (snareY - 12) + '" stroke="#a1a1aa" stroke-width="1.1"/>';
      }
    }
    if (isAcc) {
      s += '<text x="' + cx + '" y="18" fill="#facc15" font-size="13" font-weight="900" text-anchor="middle">&gt;</text>';
    }
    s += '<line x1="' + (cx + 5.5) + '" y1="' + snareY + '" x2="' + (cx + 5.5) + '" y2="' + (snareY - 22) + '" stroke="' + fill + '" stroke-width="1.6"/>';
    s += '<ellipse cx="' + cx + '" cy="' + snareY + '" rx="6.2" ry="4.5" fill="' + fill + '" transform="rotate(-18 ' + cx + ' ' + snareY + ')"/>';
    const maoCor = txt.slice(-1) === 'R' ? '#facc15' : '#60a5fa';
    s += '<text x="' + cx + '" y="' + (h - 10) + '" fill="' + maoCor + '" font-size="12" font-weight="800" text-anchor="middle">' + esc(txt) + '</text>';
    s += '</g>';
  });

  s += '</svg>';
  return s;
}

function desenharPianoSvg(notasAlvo, rootIndex, instrumento) {
  const brancas = [0, 2, 4, 5, 7, 9, 11];
  const pretas = [{ nota: 1, pos: 0.68 }, { nota: 3, pos: 1.68 }, { nota: 6, pos: 3.68 }, { nota: 8, pos: 4.68 }, { nota: 10, pos: 5.68 }];
  const keyW = 36;
  const w = 14 * keyW;
  const h = 130;
  const inst = esc(instrumento || 'Piano');

  let s = '<svg viewBox="0 0 ' + w + ' ' + h + '" width="100%" style="min-width:420px;display:block;">';
  for (let oct = 0; oct < 2; oct++) {
    brancas.forEach(function(notaIdx, i) {
      const x = (oct * 7 + i) * keyW;
      const midi = 60 + oct * 12 + notaIdx;
      const ativa = notasAlvo.indexOf(notaIdx) !== -1;
      const ehRoot = notaIdx === rootIndex;
      const fill = ativa ? (ehRoot ? '#facc15' : '#d4d4d8') : '#fafafa';
      s += '<g class="svg-note-clickable" data-midi-exact="' + midi + '" data-midi-pc="' + notaIdx + '" onclick="clicarNotaExercicioSvg(this,' + midi + ',\'' + inst + '\')">';
      s += '<rect x="' + x + '" y="2" width="' + (keyW - 2) + '" height="124" rx="4" fill="' + fill + '" stroke="#27272a" stroke-width="1.4"/>';
      if (ativa) {
        s += '<text x="' + (x + keyW / 2 - 1) + '" y="114" fill="#09090b" font-size="11" font-weight="800" text-anchor="middle" style="pointer-events:none;">' + rotuloNotaSvg(notaIdx, rootIndex) + '</text>';
      }
      s += '</g>';
    });
  }
  for (let oct = 0; oct < 2; oct++) {
    pretas.forEach(function(p) {
      const x = (oct * 7 + p.pos) * keyW;
      const midi = 60 + oct * 12 + p.nota;
      const ativa = notasAlvo.indexOf(p.nota) !== -1;
      const ehRoot = p.nota === rootIndex;
      const fill = ativa ? (ehRoot ? '#facc15' : '#71717a') : '#18181b';
      const txtCor = ehRoot ? '#09090b' : '#ffffff';
      s += '<g class="svg-note-clickable" data-midi-exact="' + midi + '" data-midi-pc="' + p.nota + '" onclick="clicarNotaExercicioSvg(this,' + midi + ',\'' + inst + '\')">';
      s += '<rect x="' + x + '" y="2" width="' + (keyW * 0.62) + '" height="76" rx="3" fill="' + fill + '" stroke="#09090b" stroke-width="1.2"/>';
      if (ativa) {
        s += '<text x="' + (x + keyW * 0.31) + '" y="65" fill="' + txtCor + '" font-size="9.5" font-weight="800" text-anchor="middle" style="pointer-events:none;">' + rotuloNotaSvg(p.nota, rootIndex) + '</text>';
      }
      s += '</g>';
    });
  }
  s += '</svg>';
  return s;
}

// ==================== DASHBOARD EVOLUCAO ====================
function alternarEscopoEvolucao() {
  const escopo = document.getElementById('filtroEscopoEvolucao').value;
  document.getElementById('filtroMesEvolucao').style.display = escopo === 'mes' ? 'inline-block' : 'none';
  renderizarDashboardEvolucao();
}

function renderizarDashboardEvolucao() {
  const escopo = document.getElementById('filtroEscopoEvolucao').value || 'mes';
  const mesFiltro = document.getElementById('filtroMesEvolucao').value || APP_STATE.mesIsoAtual;
  const diarioTodos = APP_STATE.diarioCompleto || [];

  const registros = escopo === 'total'
    ? diarioTodos
    : diarioTodos.filter(function(item) { return String(item['Data'] || '').indexOf(mesFiltro) === 0; });

  // 1. KPIs de Prática
  let totalSessoes = registros.length;
  let totalMinutos = 0;
  const diasUnicos = {};
  const porInstrumento = {};
  const sensacoes = { 'Fluindo': 0, 'Evoluindo': 0, 'Focado': 0, 'Oscilando': 0, 'Travado': 0 };
  let qtdRotina = 0, qtdLivre = 0, somaBpm = 0, qtdBpm = 0;

  (APP_STATE.instrumentos || []).forEach(function(inst) {
    if (String(inst['Ativo']).toLowerCase() === 'sim') {
      porInstrumento[inst['Nome']] = { sessoes: 0, minutos: 0, cor: inst['Cor no Painel'] || '#facc15' };
    }
  });

  registros.forEach(function(item) {
    const nome = item['Instrumento'] || 'Outro';
    const min = Number(item['Minutos Praticados']) || 0;
    totalMinutos += min;
    if (item['Data']) diasUnicos[item['Data']] = true;

    if (!porInstrumento[nome]) {
      porInstrumento[nome] = { sessoes: 0, minutos: 0, cor: nome === 'Teoria Musical' ? '#facc15' : '#a1a1aa' };
    }
    porInstrumento[nome].sessoes += 1;
    porInstrumento[nome].minutos += min;

    const stNorm = normalizarStatusDiario(item['Sensação']);
    if (sensacoes.hasOwnProperty(stNorm)) sensacoes[stNorm] += 1;
    if (item['Tipo de Registro'] === 'Treino Livre') qtdLivre++; else qtdRotina++;
    const bpmVal = Number(item['BPM Alcançado']);
    if (bpmVal > 0) { somaBpm += bpmVal; qtdBpm++; }
  });

  const numDiasAtivos = Object.keys(diasUnicos).length;
  const mediaSessao = totalSessoes ? Math.round(totalMinutos / totalSessoes) : 0;

  document.getElementById('kpiSessoes').textContent = totalSessoes;
  document.getElementById('kpiDiasAtivos').textContent = numDiasAtivos + (numDiasAtivos === 1 ? ' dia ativo' : ' dias ativos');
  document.getElementById('kpiTempoTotal').textContent = formatarDuracaoHoras(totalMinutos);
  document.getElementById('kpiMediaSessao').textContent = 'Média: ' + mediaSessao + ' min/sessão';

  // 2. KPIs de Estudos
  const bib = APP_STATE.biblioteca || [];
  const totalAulas = bib.length;
  const aulasConcluidas = bib.filter(function(a) { return String(a['Concluído']).toLowerCase() === 'sim'; }).length;
  const pctAulas = totalAulas ? Math.round((aulasConcluidas / totalAulas) * 100) : 0;
  document.getElementById('kpiAulas').textContent = aulasConcluidas + '/' + totalAulas;
  document.getElementById('kpiAulasPct').textContent = pctAulas + '% concluído';

  // 3. KPIs de Repertório
  const rep = APP_STATE.repertorio || [];
  const colStatusList = ['Status Guitarra', 'Status Violão', 'Status Piano', 'Status Bateria', 'Status Voz'];
  if (baixoAtivo()) colStatusList.push('Status Baixo');

  let musicasProntas = 0;
  let somaPctBpm = 0, qtdComBpm = 0;
  const estagiosContagem = { 'Não iniciado': 0, 'Estudando': 0, 'Toca com guia': 0, 'Pronto para banda': 0 };
  const porListaRep = {};

  rep.forEach(function(m) {
    let temPronto = false;
    colStatusList.forEach(function(col) {
      const st = m[col] || 'Não iniciado';
      if (estagiosContagem.hasOwnProperty(st)) estagiosContagem[st]++;
      if (st === 'Pronto para banda') temPronto = true;
    });
    if (temPronto) musicasProntas++;

    const bOrig = Number(m['BPM']) || 0;
    const bAtual = Number(m['BPM Atual']) || bOrig;
    if (bOrig > 0) {
      somaPctBpm += Math.min(100, (bAtual / bOrig) * 100);
      qtdComBpm++;
    }
    const ln = m['Lista Repertório'] || 'Sem lista';
    porListaRep[ln] = (porListaRep[ln] || 0) + 1;
  });

  const mediaPctBpm = qtdComBpm ? Math.round(somaPctBpm / qtdComBpm) : 0;
  document.getElementById('kpiRepertorio').textContent = musicasProntas + '/' + rep.length;
  document.getElementById('kpiBpmMedioRep').textContent = 'BPM médio: ' + mediaPctBpm + '%';

  // 4. Gráfico 14 dias (SVG)
  renderizarGrafico14Dias(diarioTodos);

  // 4b. Evolução Avançada (Diagnóstico, Consistência, Heatmap 28d, Recência e Tendência 8 semanas)
  renderizarEvolucaoAvancada(diarioTodos, registros, escopo, mesFiltro, porInstrumento, sensacoes);

  // 5. Distribuição por Instrumento
  const chavesInst = Object.keys(porInstrumento).sort(function(a, b) {
    return porInstrumento[b].minutos - porInstrumento[a].minutos;
  });
  let maxMin = 1;
  chavesInst.forEach(function(k) { if (porInstrumento[k].minutos > maxMin) maxMin = porInstrumento[k].minutos; });

  const mapaEl = document.getElementById('mapaBarrasContainer');
  if (!chavesInst.length) {
    mapaEl.innerHTML = '<p>Nenhum instrumento ativo.</p>';
  } else {
    mapaEl.innerHTML = chavesInst.map(function(nome) {
      const info = porInstrumento[nome];
      const pctTempo = totalMinutos > 0 ? Math.round((info.minutos / totalMinutos) * 100) : 0;
      const largura = info.minutos === 0 ? 0 : Math.max(6, Math.round((info.minutos / maxMin) * 100));
      return '<div class="bar-row">' +
        '<div class="bar-header"><strong>' + emojiInst(nome) + '</strong><span style="color:var(--muted);">' + info.sessoes + 'x • ' + formatarDuracaoHoras(info.minutos) + ' (' + pctTempo + '%)</span></div>' +
        '<div class="bar-track"><div class="bar-fill" style="width:' + largura + '%;background:' + esc(info.cor) + ';"></div></div>' +
      '</div>';
    }).join('');
  }

  // 6. Avaliação e Perfil das Sessões (5 status)
  const totalSens = sensacoes.Fluindo + sensacoes.Evoluindo + sensacoes.Focado + sensacoes.Oscilando + sensacoes.Travado;
  const pFlu = totalSens ? Math.round((sensacoes.Fluindo / totalSens) * 100) : 0;
  const pEvo = totalSens ? Math.round((sensacoes.Evoluindo / totalSens) * 100) : 0;
  const pFoc = totalSens ? Math.round((sensacoes.Focado / totalSens) * 100) : 0;
  const pOsc = totalSens ? Math.round((sensacoes.Oscilando / totalSens) * 100) : 0;
  const pTrav = totalSens ? Math.max(0, 100 - pFlu - pEvo - pFoc - pOsc) : 0;
  const mediaBpm = qtdBpm ? Math.round(somaBpm / qtdBpm) + ' BPM' : '-';

  document.getElementById('perfilSessoesContainer').innerHTML =
    '<div style="margin-bottom:14px;">' +
      '<div class="bar-header"><span>Clima das sessões</span><span>' + totalSens + ' avaliadas</span></div>' +
      '<div class="stacked-bar">' +
        '<div class="stacked-seg" style="width:' + pFlu + '%;background:#22c55e;"></div>' +
        '<div class="stacked-seg" style="width:' + pEvo + '%;background:#38bdf8;"></div>' +
        '<div class="stacked-seg" style="width:' + pFoc + '%;background:#facc15;"></div>' +
        '<div class="stacked-seg" style="width:' + pOsc + '%;background:#f59e0b;"></div>' +
        '<div class="stacked-seg" style="width:' + pTrav + '%;background:#ef4444;"></div>' +
      '</div>' +
      '<div class="legend-row">' +
        '<span class="legend-item"><span class="legend-dot" style="background:#22c55e;"></span>Fluindo: ' + sensacoes.Fluindo + '</span>' +
        '<span class="legend-item"><span class="legend-dot" style="background:#38bdf8;"></span>Evoluindo: ' + sensacoes.Evoluindo + '</span>' +
        '<span class="legend-item"><span class="legend-dot" style="background:#facc15;"></span>Focado: ' + sensacoes.Focado + '</span>' +
        '<span class="legend-item"><span class="legend-dot" style="background:#f59e0b;"></span>Oscilando: ' + sensacoes.Oscilando + '</span>' +
        '<span class="legend-item"><span class="legend-dot" style="background:#ef4444;"></span>Travado: ' + sensacoes.Travado + '</span>' +
      '</div>' +
    '</div>' +
    '<div class="form-grid-3">' +
      '<div class="stat-box"><div class="stat-num" style="font-size:20px;">' + qtdRotina + '</div><div class="stat-label">Dirigidas</div></div>' +
      '<div class="stat-box"><div class="stat-num" style="font-size:20px;">' + qtdLivre + '</div><div class="stat-label">Livre</div></div>' +
      '<div class="stat-box"><div class="stat-num" style="font-size:20px;">' + mediaBpm + '</div><div class="stat-label">BPM Médio</div></div>' +
    '</div>';

  // 7. Progresso nos Estudos
  const niveisResumo = ['Básico', 'Intermediário', 'Avançado'].map(function(nv) {
    const doNv = bib.filter(function(a) { return a['Nível'] === nv; });
    const conc = doNv.filter(function(a) { return String(a['Concluído']).toLowerCase() === 'sim'; }).length;
    const pct = doNv.length ? Math.round((conc / doNv.length) * 100) : 0;
    return '<div class="bar-row">' +
      '<div class="bar-header"><strong>' + nv + '</strong><span style="color:var(--muted);">' + conc + '/' + doNv.length + ' (' + pct + '%)</span></div>' +
      '<div class="bar-track"><div class="bar-fill" style="width:' + pct + '%;background:var(--accent);"></div></div>' +
    '</div>';
  }).join('');

  const frentesEst = obterListaInstrumentosAtivos(false).concat(['Teoria Musical']);
  const porFrenteHtml = frentesEst.map(function(fr) {
    const daFr = bib.filter(function(a) { return a['Instrumento'] === fr; });
    const conc = daFr.filter(function(a) { return String(a['Concluído']).toLowerCase() === 'sim'; }).length;
    const pct = daFr.length ? Math.round((conc / daFr.length) * 100) : 0;
    return '<div class="row-between" style="font-size:13px;padding:5px 0;border-bottom:1px solid var(--border);">' +
      '<span>' + emojiInst(fr) + '</span>' +
      '<span style="color:var(--text-soft);font-weight:600;">' + conc + '/' + daFr.length + ' (' + pct + '%)</span>' +
    '</div>';
  }).join('');

  document.getElementById('dashEstudosContainer').innerHTML =
    niveisResumo +
    '<div style="margin-top:14px;">' + porFrenteHtml + '</div>';

  // 8. Métricas do Repertório
  const totalSlots = rep.length * colStatusList.length;
  const pPronto = totalSlots ? Math.round((estagiosContagem['Pronto para banda'] / totalSlots) * 100) : 0;
  const pGuia = totalSlots ? Math.round((estagiosContagem['Toca com guia'] / totalSlots) * 100) : 0;
  const pEst = totalSlots ? Math.round((estagiosContagem['Estudando'] / totalSlots) * 100) : 0;
  const pNao = totalSlots ? Math.max(0, 100 - pPronto - pGuia - pEst) : 0;

  const listasKeys = Object.keys(porListaRep).sort(function(a, b) { return porListaRep[b] - porListaRep[a]; });
  const listasHtml = listasKeys.length
    ? listasKeys.map(function(ln) {
        return '<div class="row-between" style="font-size:13px;padding:6px 0;border-bottom:1px solid var(--border);">' +
          '<span>' + esc(ln) + '</span>' +
          '<span class="pill">' + porListaRep[ln] + (porListaRep[ln] === 1 ? ' música' : ' músicas') + '</span>' +
        '</div>';
      }).join('')
    : '<p>Nenhuma música cadastrada no repertório.</p>';

  document.getElementById('dashRepertorioContainer').innerHTML =
    '<div style="margin-bottom:14px;">' +
      '<div class="bar-header"><span>Domínio por instrumento (' + totalSlots + ' frentes)</span><span>' + pPronto + '% pronto</span></div>' +
      '<div class="stacked-bar">' +
        '<div class="stacked-seg" style="width:' + pPronto + '%;background:#22c55e;"></div>' +
        '<div class="stacked-seg" style="width:' + pGuia + '%;background:#facc15;"></div>' +
        '<div class="stacked-seg" style="width:' + pEst + '%;background:#3b82f6;"></div>' +
        '<div class="stacked-seg" style="width:' + pNao + '%;background:#3f3f46;"></div>' +
      '</div>' +
      '<div class="legend-row">' +
        '<span class="legend-item"><span class="legend-dot" style="background:#22c55e;"></span>Pronto: ' + estagiosContagem['Pronto para banda'] + '</span>' +
        '<span class="legend-item"><span class="legend-dot" style="background:#facc15;"></span>Com guia: ' + estagiosContagem['Toca com guia'] + '</span>' +
        '<span class="legend-item"><span class="legend-dot" style="background:#3b82f6;"></span>Estudando: ' + estagiosContagem['Estudando'] + '</span>' +
        '<span class="legend-item"><span class="legend-dot" style="background:#3f3f46;"></span>Não iniciado: ' + estagiosContagem['Não iniciado'] + '</span>' +
      '</div>' +
    '</div>' +
    '<div class="label" style="margin-top:12px;">Músicas por Lista</div>' +
    listasHtml;
}

function renderizarGrafico14Dias(diarioTodos) {
  const hoje = new Date(APP_STATE.dataIso + 'T12:00:00');
  const dias = [];
  const mapaMin = {};
  diarioTodos.forEach(function(item) {
    const dt = String(item['Data'] || '').trim();
    if (dt) mapaMin[dt] = (mapaMin[dt] || 0) + (Number(item['Minutos Praticados']) || 0);
  });

  let soma14 = 0, maxDia = 30;
  for (let i = 13; i >= 0; i--) {
    const d = new Date(hoje.getTime() - i * 24 * 60 * 60 * 1000);
    const y = d.getFullYear();
    const m = ('0' + (d.getMonth() + 1)).slice(-2);
    const day = ('0' + d.getDate()).slice(-2);
    const iso = y + '-' + m + '-' + day;
    const val = mapaMin[iso] || 0;
    soma14 += val;
    if (val > maxDia) maxDia = val;
    dias.push({ label: day + '/' + m, min: val });
  }

  document.getElementById('chart14Resumo').textContent = formatarDuracaoHoras(soma14) + ' nos últimos 14 dias';

  const w = 560, h = 136, padX = 14, padTop = 20, barAreaH = 84;
  const colW = (w - padX * 2) / 14;
  const claro = ehTemaClaro();
  const baseLine = claro ? '#e4e4e7' : '#27272a';
  const barZero = claro ? '#e4e4e7' : '#27272a';
  const barActive = claro ? '#eab308' : '#facc15';
  const txtVal = claro ? '#27272a' : '#d4d4d8';
  const txtAxis = claro ? '#71717a' : '#a1a1aa';

  let svg = '<svg viewBox="0 0 ' + w + ' ' + h + '" width="100%" style="display:block;height:auto;">';
  svg += '<line x1="' + padX + '" y1="' + (padTop + barAreaH) + '" x2="' + (w - padX) + '" y2="' + (padTop + barAreaH) + '" stroke="' + baseLine + '" stroke-width="1"/>';

  dias.forEach(function(d, idx) {
    const bh = d.min > 0 ? Math.max(6, Math.round((d.min / maxDia) * barAreaH)) : 2;
    const x = padX + idx * colW + colW * 0.2;
    const bw = colW * 0.6;
    const y = padTop + barAreaH - bh;
    const cor = d.min > 0 ? barActive : barZero;
    svg += '<rect x="' + x + '" y="' + y + '" width="' + bw + '" height="' + bh + '" rx="3" fill="' + cor + '"/>';
    if (d.min > 0) {
      svg += '<text x="' + (x + bw / 2) + '" y="' + (y - 5) + '" fill="' + txtVal + '" font-size="9.5" font-weight="700" text-anchor="middle">' + d.min + '</text>';
    }
    if (idx % 2 === 1 || idx === 13) {
      svg += '<text x="' + (x + bw / 2) + '" y="' + (h - 6) + '" fill="' + txtAxis + '" font-size="9.5" text-anchor="middle">' + d.label + '</text>';
    }
  });

  svg += '</svg>';
  document.getElementById('chart14DiasSvg').innerHTML = svg;
}

function renderizarEvolucaoAvancada(diarioTodos, registros, escopo, mesFiltro, porInstrumento, sensacoes) {
  const escopoTag = document.getElementById('evalEscopoTag');
  if (escopoTag) escopoTag.textContent = escopo === 'total' ? 'Histórico total' : ('Mês: ' + mesFiltro);

  const hojeIso = (APP_STATE && APP_STATE.dataIso) ? APP_STATE.dataIso : new Date().toISOString().slice(0, 10);
  const hojeDate = new Date(hojeIso + 'T12:00:00');
  const msDia = 24 * 60 * 60 * 1000;

  function dateParaIso(dt) {
    return dt.getFullYear() + '-' + ('0' + (dt.getMonth() + 1)).slice(-2) + '-' + ('0' + dt.getDate()).slice(-2);
  }

  // Mapa diário de minutos e última prática por instrumento
  const mapaMinDia = {};
  const ultimaDataPorInst = {};
  const sessoesTotalPorInst = {};

  (diarioTodos || []).forEach(function(item) {
    const dt = String(item['Data'] || '').slice(0, 10);
    if (!dt) return;
    const min = Number(item['Minutos Praticados']) || 0;
    mapaMinDia[dt] = (mapaMinDia[dt] || 0) + min;
    const inst = item['Instrumento'] || '';
    if (inst) {
      sessoesTotalPorInst[inst] = (sessoesTotalPorInst[inst] || 0) + 1;
      if (!ultimaDataPorInst[inst] || dt > ultimaDataPorInst[inst]) {
        ultimaDataPorInst[inst] = dt;
      }
    }
  });

  // 1. Sequência atual (streak) e recorde histórico
  const datasOrdenadas = Object.keys(mapaMinDia).filter(function(k) { return mapaMinDia[k] > 0; }).sort();
  let streakRecorde = 0;
  let seqTemp = 0;
  let prevTime = null;
  datasOrdenadas.forEach(function(iso) {
    const t = new Date(iso + 'T12:00:00').getTime();
    if (prevTime !== null && Math.round((t - prevTime) / msDia) === 1) {
      seqTemp++;
    } else {
      seqTemp = 1;
    }
    if (seqTemp > streakRecorde) streakRecorde = seqTemp;
    prevTime = t;
  });

  let streakAtual = 0;
  const ontemIso = dateParaIso(new Date(hojeDate.getTime() - msDia));
  let cursor = mapaMinDia[hojeIso] > 0 ? new Date(hojeDate.getTime()) : (mapaMinDia[ontemIso] > 0 ? new Date(hojeDate.getTime() - msDia) : null);
  while (cursor && mapaMinDia[dateParaIso(cursor)] > 0) {
    streakAtual++;
    cursor = new Date(cursor.getTime() - msDia);
  }

  // 2. Comparação 7 dias atuais vs 7 dias anteriores + média das últimas 8 semanas
  let minSemAtual = 0, minSemAnt = 0;
  for (let i = 0; i < 7; i++) {
    minSemAtual += mapaMinDia[dateParaIso(new Date(hojeDate.getTime() - i * msDia))] || 0;
    minSemAnt += mapaMinDia[dateParaIso(new Date(hojeDate.getTime() - (i + 7) * msDia))] || 0;
  }

  const semanas8 = [];
  let soma8Sem = 0;
  for (let s = 7; s >= 0; s--) {
    let somaSem = 0;
    const fimSem = new Date(hojeDate.getTime() - s * 7 * msDia);
    for (let d = 0; d < 7; d++) {
      somaSem += mapaMinDia[dateParaIso(new Date(fimSem.getTime() - d * msDia))] || 0;
    }
    soma8Sem += somaSem;
    semanas8.push({
      label: ('0' + fimSem.getDate()).slice(-2) + '/' + ('0' + (fimSem.getMonth() + 1)).slice(-2),
      min: somaSem
    });
  }
  const mediaSemanal8 = Math.round(soma8Sem / 8);

  const elStAtual = document.getElementById('evalStreakAtual');
  const elStSub = document.getElementById('evalStreakSub');
  const elStRec = document.getElementById('evalStreakRecorde');
  const elSemAt = document.getElementById('evalSemanaAtual');
  const elSemAnt = document.getElementById('evalSemanaAnteriorSub');
  const elMedSem = document.getElementById('evalMediaSemanal');
  const elDelta = document.getElementById('evalSemanaDeltaBadge');

  if (elStAtual) elStAtual.textContent = streakAtual + 'd';
  if (elStSub) elStSub.textContent = streakAtual > 0 ? (mapaMinDia[hojeIso] > 0 ? 'Hoje garantido ✓' : 'Pratique hoje p/ manter') : 'Comece uma nova sequência';
  if (elStRec) elStRec.textContent = streakRecorde + 'd';
  if (elSemAt) elSemAt.textContent = formatarDuracaoHoras(minSemAtual);
  if (elSemAnt) elSemAnt.textContent = 'Semana ant.: ' + formatarDuracaoHoras(minSemAnt);
  if (elMedSem) elMedSem.textContent = formatarDuracaoHoras(mediaSemanal8);

  if (elDelta) {
    if (minSemAnt === 0 && minSemAtual > 0) {
      elDelta.textContent = '↑ Semana ativa';
      elDelta.className = 'pill pill-ok';
    } else if (minSemAnt > 0) {
      const pctDiff = Math.round(((minSemAtual - minSemAnt) / minSemAnt) * 100);
      elDelta.textContent = (pctDiff >= 0 ? '↑ +' : '↓ ') + pctDiff + '% vs. semana anterior';
      elDelta.className = 'pill ' + (pctDiff >= 0 ? 'pill-ok' : 'pill-warn');
    } else {
      elDelta.textContent = 'Sem registros recentes';
      elDelta.className = 'pill';
    }
  }

  // 3. Mapa de Frequência (28 dias)
  const heatEl = document.getElementById('evalHeatmap28');
  const heatRes = document.getElementById('evalHeatmapResumo');
  if (heatEl) {
    let diasAtivos28 = 0;
    const cells = [];
    for (let i = 27; i >= 0; i--) {
      const d = new Date(hojeDate.getTime() - i * msDia);
      const iso = dateParaIso(d);
      const min = mapaMinDia[iso] || 0;
      if (min > 0) diasAtivos28++;
      let lvl = '';
      if (min >= 60) lvl = 'lvl-4';
      else if (min >= 40) lvl = 'lvl-3';
      else if (min >= 20) lvl = 'lvl-2';
      else if (min > 0) lvl = 'lvl-1';
      const dataBr = ('0' + d.getDate()).slice(-2) + '/' + ('0' + (d.getMonth() + 1)).slice(-2);
      cells.push('<div class="eval-heat-cell ' + lvl + '" title="' + dataBr + ': ' + min + ' min">' + (min > 0 ? min : '') + '</div>');
    }
    heatEl.innerHTML = cells.join('');
    if (heatRes) heatRes.textContent = diasAtivos28 + ' de 28 dias ativos (' + Math.round((diasAtivos28 / 28) * 100) + '%)';
  }

  // 4. Pulso dos Instrumentos (Recência)
  const ativos = obterListaInstrumentosAtivos(false);
  const recenciaList = ativos.map(function(nome) {
    const ult = ultimaDataPorInst[nome] || '';
    const diasSem = ult ? Math.max(0, Math.round((hojeDate.getTime() - new Date(ult + 'T12:00:00').getTime()) / msDia)) : null;
    return {
      nome: nome,
      ultimaData: ult,
      diasSem: diasSem,
      totalSessoes: sessoesTotalPorInst[nome] || 0,
      minPeriodo: (porInstrumento[nome] && porInstrumento[nome].minutos) || 0
    };
  }).sort(function(a, b) {
    if (a.diasSem === null && b.diasSem === null) return 0;
    if (a.diasSem === null) return 1;
    if (b.diasSem === null) return -1;
    return b.diasSem - a.diasSem;
  });

  const recBox = document.getElementById('evalRecenciaInstBox');
  if (recBox) {
    if (!recenciaList.length) {
      recBox.innerHTML = '<p>Nenhum instrumento ativo configurado.</p>';
    } else {
      recBox.innerHTML = recenciaList.map(function(r) {
        let txtRec = 'Sem registros';
        let dotCls = 'eval-dot-idle';
        let pillCls = 'pill';
        if (r.diasSem === 0) { txtRec = 'Hoje'; dotCls = 'eval-dot-ok'; pillCls = 'pill pill-ok'; }
        else if (r.diasSem === 1) { txtRec = 'Ontem'; dotCls = 'eval-dot-ok'; pillCls = 'pill pill-ok'; }
        else if (r.diasSem !== null && r.diasSem <= 4) { txtRec = 'Há ' + r.diasSem + ' dias'; dotCls = 'eval-dot-ok'; pillCls = 'pill'; }
        else if (r.diasSem !== null && r.diasSem <= 10) { txtRec = 'Há ' + r.diasSem + ' dias'; dotCls = 'eval-dot-warn'; pillCls = 'pill pill-warn'; }
        else if (r.diasSem !== null) { txtRec = 'Há ' + r.diasSem + ' dias'; dotCls = 'eval-dot-alert'; pillCls = 'pill pill-danger'; }

        return '<div class="eval-recencia-row">' +
          '<div class="eval-recencia-left">' +
            '<span class="eval-dot-status ' + dotCls + '"></span>' +
            '<div>' +
              '<strong style="font-size:13.5px;">' + emojiInst(r.nome) + '</strong>' +
              '<div style="font-size:11.5px;color:var(--muted);">' + r.totalSessoes + (r.totalSessoes === 1 ? ' sessão no histórico' : ' sessões no histórico') + '</div>' +
            '</div>' +
          '</div>' +
          '<span class="' + pillCls + '">' + txtRec + '</span>' +
        '</div>';
      }).join('');
    }
  }

  // 5. Tendência Semanal (8 semanas) em SVG
  const tendEl = document.getElementById('evalTendencia8SemSvg');
  const tendRes = document.getElementById('evalTendenciaResumo');
  if (tendRes) tendRes.textContent = formatarDuracaoHoras(soma8Sem) + ' em 8 semanas';
  if (tendEl) {
    const w = 440, h = 152, padX = 24, padTop = 22, chartH = 92;
    const maxS = Math.max(60, Math.max.apply(null, semanas8.map(function(x) { return x.min; })));
    const stepX = (w - padX * 2) / 7;
    const claro = ehTemaClaro();
    const gridCor = claro ? '#e4e4e7' : '#27272a';
    const lineCor = claro ? '#ca8a04' : '#facc15';
    const fillCor = claro ? 'rgba(234,179,8,0.16)' : 'rgba(250,204,21,0.16)';
    const txtVal = claro ? '#27272a' : '#e4e4e7';
    const txtAxis = claro ? '#71717a' : '#a1a1aa';

    const pts = semanas8.map(function(s, idx) {
      return {
        x: Math.round(padX + idx * stepX),
        y: Math.round(padTop + chartH - (s.min / maxS) * chartH),
        min: s.min,
        label: s.label
      };
    });

    const linePath = pts.map(function(p, i) { return (i === 0 ? 'M' : 'L') + p.x + ' ' + p.y; }).join(' ');
    const areaPath = linePath + ' L' + pts[pts.length - 1].x + ' ' + (padTop + chartH) + ' L' + pts[0].x + ' ' + (padTop + chartH) + ' Z';

    let svg8 = '<svg viewBox="0 0 ' + w + ' ' + h + '" width="100%" style="display:block;height:auto;">';
    svg8 += '<line x1="' + padX + '" y1="' + (padTop + chartH) + '" x2="' + (w - padX) + '" y2="' + (padTop + chartH) + '" stroke="' + gridCor + '" stroke-width="1"/>';
    svg8 += '<line x1="' + padX + '" y1="' + (padTop + chartH / 2) + '" x2="' + (w - padX) + '" y2="' + (padTop + chartH / 2) + '" stroke="' + gridCor + '" stroke-dasharray="3 3" stroke-width="1"/>';
    svg8 += '<path d="' + areaPath + '" fill="' + fillCor + '"/>';
    svg8 += '<path d="' + linePath + '" fill="none" stroke="' + lineCor + '" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>';
    pts.forEach(function(p) {
      svg8 += '<circle cx="' + p.x + '" cy="' + p.y + '" r="4" fill="' + lineCor + '"/>';
      if (p.min > 0) {
        svg8 += '<text x="' + p.x + '" y="' + (p.y - 8) + '" fill="' + txtVal + '" font-size="10" font-weight="700" text-anchor="middle">' + p.min + 'm</text>';
      }
      svg8 += '<text x="' + p.x + '" y="' + (h - 8) + '" fill="' + txtAxis + '" font-size="9.5" text-anchor="middle">' + p.label + '</text>';
    });
    svg8 += '</svg>';
    tendEl.innerHTML = svg8;
  }

  // 6. Diagnóstico Inteligente & Recomendações
  const diagBox = document.getElementById('evalDiagnosticoBox');
  if (!diagBox) return;

  const insights = [];

  // 6a. Instrumentos em pausa prolongada
  const pausados = recenciaList.filter(function(r) { return r.diasSem !== null && r.diasSem >= 5; });
  const nuncaRegistrados = recenciaList.filter(function(r) { return r.diasSem === null; });
  if (pausados.length) {
    const topPausado = pausados[0];
    const outros = pausados.slice(1, 3).map(function(x) { return x.nome + ' (' + x.diasSem + 'd)'; });
    insights.push({
      tone: topPausado.diasSem >= 10 ? 'tone-alert' : 'tone-warn',
      icon: '⏳',
      title: topPausado.nome + ' em pausa há ' + topPausado.diasSem + ' dias',
      desc: 'Uma retomada breve de 15 minutos ajuda a reativar a coordenação e evitar perda de fluência' +
        (outros.length ? '. Também merecem atenção: ' + outros.join(' e ') + '.' : '.')
    });
  } else if (nuncaRegistrados.length && diarioTodos.length > 0) {
    const nomesSem = nuncaRegistrados.slice(0, 3).map(function(x) { return x.nome; }).join(', ');
    insights.push({
      tone: 'tone-info',
      icon: '🧭',
      title: 'Instrumentos ainda sem histórico',
      desc: 'Você ainda não registrou sessões de ' + nomesSem + '. Quando praticá-los, inclua no Diário para acompanhar o equilíbrio da sua rotina.'
    });
  }

  // 6b. Cadência semanal e sequência
  if (minSemAtual > 0 && minSemAnt > 0) {
    const diff = Math.round(((minSemAtual - minSemAnt) / minSemAnt) * 100);
    if (diff >= 15) {
      insights.push({
        tone: 'tone-ok',
        icon: '📈',
        title: 'Ritmo em ascensão nesta semana',
        desc: 'Você acumulou ' + formatarDuracaoHoras(minSemAtual) + ' nos últimos 7 dias — ' + diff + '% acima da semana anterior (' + formatarDuracaoHoras(minSemAnt) + ').' +
          (streakAtual >= 3 ? ' Sua sequência atual já soma ' + streakAtual + ' dias seguidos.' : '')
      });
    } else if (diff <= -25) {
      insights.push({
        tone: 'tone-warn',
        icon: '📉',
        title: 'Volume reduzido em relação à semana passada',
        desc: 'Foram ' + formatarDuracaoHoras(minSemAtual) + ' nos últimos 7 dias contra ' + formatarDuracaoHoras(minSemAnt) + ' na semana anterior. Sessões mais curtas e frequentes costumam destravar a constância.'
      });
    } else {
      insights.push({
        tone: 'tone-ok',
        icon: '🎯',
        title: 'Constância estável na semana',
        desc: 'Você manteve ' + formatarDuracaoHoras(minSemAtual) + ' nos últimos 7 dias, em linha com sua média recente de ' + formatarDuracaoHoras(mediaSemanal8) + ' por semana.'
      });
    }
  } else if (minSemAtual > 0) {
    insights.push({
      tone: 'tone-ok',
      icon: '🔥',
      title: 'Semana em movimento',
      desc: 'Você já somou ' + formatarDuracaoHoras(minSemAtual) + ' nos últimos 7 dias' + (streakAtual >= 2 ? ', mantendo ' + streakAtual + ' dias consecutivos de prática.' : '.')
    });
  } else {
    insights.push({
      tone: 'tone-info',
      icon: '🎹',
      title: 'Sem registros nos últimos 7 dias',
      desc: 'Assim que registrar uma nova sessão no Diário, o painel volta a mapear seu ritmo semanal e sua sequência ativa.'
    });
  }

  // 6c. Equilíbrio entre instrumentos no período
  const instComTempo = Object.keys(porInstrumento)
    .map(function(k) { return { nome: k, min: porInstrumento[k].minutos }; })
    .filter(function(x) { return x.min > 0; })
    .sort(function(a, b) { return b.min - a.min; });
  const totalMinPer = instComTempo.reduce(function(acc, x) { return acc + x.min; }, 0);
  if (instComTempo.length >= 2 && totalMinPer > 0) {
    const pctTop = Math.round((instComTempo[0].min / totalMinPer) * 100);
    if (pctTop >= 70) {
      insights.push({
        tone: 'tone-info',
        icon: '⚖️',
        title: 'Foco concentrado em ' + instComTempo[0].nome + ' (' + pctTop + '%)',
        desc: 'A maior parte do tempo no período foi dedicada a ' + instComTempo[0].nome + '. Se a intenção for desenvolver múltiplas frentes em paralelo, vale reservar blocos curtos para os demais instrumentos.'
      });
    }
  }

  // 6d. Clima das sessões
  const totS = sensacoes.Fluindo + sensacoes.Evoluindo + sensacoes.Focado + sensacoes.Oscilando + sensacoes.Travado;
  if (totS >= 3) {
    const positivas = sensacoes.Fluindo + sensacoes.Evoluindo + sensacoes.Focado;
    const atrito = sensacoes.Travado + sensacoes.Oscilando;
    const pctPos = Math.round((positivas / totS) * 100);
    if (atrito > positivas) {
      insights.push({
        tone: 'tone-warn',
        icon: '🧩',
        title: 'Sessões recentes com maior nível de atrito',
        desc: Math.round((atrito / totS) * 100) + '% das sessões no período ficaram em "Oscilando" ou "Travado". Reduzir o andamento e isolar trechos menores costuma acelerar a consolidação.'
      });
    } else if (pctPos >= 75) {
      insights.push({
        tone: 'tone-ok',
        icon: '✨',
        title: 'Qualidade de prática consistente',
        desc: pctPos + '% das suas sessões foram registradas como Focado, Evoluindo ou Fluindo — um bom sinal de que a dificuldade está bem calibrada.'
      });
    }
  }

  // 6e. Memória do Repertório
  let memDue = 0, memProntas = 0;
  (APP_STATE.repertorio || []).forEach(function(m) {
    if (typeof lerProgressoMemorizacao !== 'function') return;
    const prog = lerProgressoMemorizacao(m['ID Música']);
    const saude = calcularSaudeMemoria(prog);
    const badge = calcularNivelMemorizacao(prog);
    if (saude.estado === 'due' || saude.estado === 'warn') memDue++;
    if (badge.nivel >= 4) memProntas++;
  });
  if (memDue > 0) {
    insights.push({
      tone: 'tone-warn',
      icon: '🧠',
      title: memDue + (memDue === 1 ? ' música pedindo revisão de memória' : ' músicas pedindo revisão de memória'),
      desc: 'Faça uma passada rápida na Tela Fechada para reforçar a retenção de longo prazo' + (memProntas > 0 ? ' — você já tem ' + memProntas + ' prontas para o palco.' : '.')
    });
  }

  diagBox.innerHTML = insights.slice(0, 5).map(function(ins) {
    return '<div class="eval-insight-item ' + ins.tone + '">' +
      '<div class="eval-insight-icon">' + ins.icon + '</div>' +
      '<div>' +
        '<div class="eval-insight-title">' + esc(ins.title) + '</div>' +
        '<p class="eval-insight-desc">' + esc(ins.desc) + '</p>' +
      '</div>' +
    '</div>';
  }).join('');
}

// ==================== GESTAO (FULL CRUD DESAFIOS & INSTRUMENTOS) ====================
function preencherGestao() {
  document.getElementById('cfgBloco1').value = BLOCOS_MIN[1];
  document.getElementById('cfgBloco2').value = BLOCOS_MIN[2];
  document.getElementById('cfgBloco3').value = BLOCOS_MIN[3];

  carregarDesafioNoFormulario(APP_STATE.desafioAtual);
  renderizarListaDesafiosGestao();

  const listaPlano = obterListaInstrumentosAtivos(true);
  document.getElementById('cfgPlanoPrincipal').innerHTML = listaPlano.map(function(nome) {
    return '<option value="' + esc(nome) + '">' + emojiInst(nome) + '</option>';
  }).join('');
  document.getElementById('cfgPlanoSecundario').innerHTML = '<option value="">Nenhum</option>' + listaPlano.map(function(nome) {
    return '<option value="' + esc(nome) + '">' + emojiInst(nome) + '</option>';
  }).join('');

  document.getElementById('cfgPlanoDia').value = APP_STATE.diaAtual;
  carregarFormularioDia();
  renderizarInstrumentosGestao();
}

function carregarDesafioNoFormulario(d) {
  document.getElementById('cfgDesafioRow').value = (d && d._row) ? String(d._row) : '';
  const dataDesafio = (d && d['Mês Ano'] && /^\d{4}-\d{2}-\d{2}$/.test(d['Mês Ano'])) ? d['Mês Ano'] : APP_STATE.dataIso;
  document.getElementById('cfgDesafioData').value = dataDesafio;
  document.getElementById('cfgDesafioStatus').value = (d && d['Status']) ? d['Status'] : 'Em andamento';
  document.getElementById('cfgDesafioTitulo').value = (d && d['Título do Desafio']) ? d['Título do Desafio'] : '';
  document.getElementById('cfgDesafioDesc').value = (d && d['Descrição da Meta']) ? d['Descrição da Meta'] : '';

  const selecionadosDesafio = (d && d['Instrumentos Previstos'])
    ? d['Instrumentos Previstos'].split(',').map(function(x) { return x.trim(); })
    : [];
  const listaDesafio = obterListaInstrumentosAtivos(false).concat(['GarageBand']);
  document.getElementById('cfgDesafioInstChecks').innerHTML = listaDesafio.map(function(nome) {
    const checked = selecionadosDesafio.indexOf(nome) !== -1 ? ' checked' : '';
    return '<label class="check-item"><input type="checkbox" class="desafio-inst-check" value="' + esc(nome) + '"' + checked + '><span>' + emojiInst(nome) + '</span></label>';
  }).join('');
}

function novoDesafioGestao() {
  carregarDesafioNoFormulario({ _row: '', 'Mês Ano': APP_STATE.dataIso, 'Status': 'Em andamento', 'Título do Desafio': '', 'Descrição da Meta': '', 'Instrumentos Previstos': '' });
  document.getElementById('cfgDesafioTitulo').focus();
  mostrarToast('Formulário pronto para novo desafio');
}

function editarDesafioDaLista(btn) {
  const row = Number(btn.getAttribute('data-row'));
  const d = (APP_STATE.desafios || []).find(function(item) { return Number(item._row) === row; });
  if (!d) return;
  carregarDesafioNoFormulario(d);
  document.getElementById('cardGestaoDesafio').scrollIntoView({ behavior: 'smooth' });
}

async function excluirDesafioDaLista(btn) {
  const row = String(btn.getAttribute('data-row') || '');
  const ok = await confirmarAcao('Excluir este desafio mensal?', 'Excluir desafio', 'Excluir');
  if (!ok) return;

  const snapshot = (APP_STATE.desafios || []).slice();
  APP_STATE.desafios = snapshot.filter(function(d) { return String(d._row) !== row; });
  APP_STATE.desafioAtual = APP_STATE.desafios.length ? APP_STATE.desafios[APP_STATE.desafios.length - 1] : null;
  renderizarTudo(false);
  mostrarToast('Desafio excluído', 'success');

  chamarApi('excluirDesafioMensal', { rowIndex: row })
    .then(function(novaLista) {
      APP_STATE.desafios = novaLista;
      APP_STATE.desafioAtual = novaLista.length ? novaLista[novaLista.length - 1] : null;
      salvarCacheLocal();
      renderizarTudo(false);
    })
    .catch(function(e) {
      APP_STATE.desafios = snapshot;
      APP_STATE.desafioAtual = snapshot.length ? snapshot[snapshot.length - 1] : null;
      renderizarTudo(false);
      mostrarToast('Erro: ' + e.message, 'error');
    });
}

function renderizarListaDesafiosGestao() {
  const lista = (APP_STATE.desafios || []).slice().reverse();
  const el = document.getElementById('listaDesafiosGestao');
  if (!lista.length) { el.innerHTML = '<p>Nenhum desafio cadastrado.</p>'; return; }

  el.innerHTML = lista.map(function(d) {
    return '<div class="desafio-list-item">' +
      '<div class="row-between" style="align-items:flex-start;">' +
        '<div>' +
          '<strong style="font-size:14px;">' + esc(d['Título do Desafio'] || 'Sem título') + '</strong>' +
          '<p style="font-size:12px;">' + esc(formatarDataBr(d['Mês Ano'])) + ' • ' + esc(d['Status']) + '</p>' +
        '</div>' +
        '<div style="display:flex;gap:6px;">' +
          '<button type="button" class="btn btn-xs" data-row="' + esc(d._row) + '" onclick="editarDesafioDaLista(this)">Editar</button>' +
          '<button type="button" class="btn btn-xs btn-danger" data-row="' + esc(d._row) + '" onclick="excluirDesafioDaLista(this)">Excluir</button>' +
        '</div>' +
      '</div>' +
    '</div>';
  }).join('');
}

function preencherSelectComValor(selectId, opcoes, valorAtual) {
  const lista = opcoes.slice();
  if (valorAtual && lista.indexOf(valorAtual) === -1) lista.unshift(valorAtual);
  const el = document.getElementById(selectId);
  el.innerHTML = lista.map(function(opt) { return '<option value="' + esc(opt) + '">' + esc(opt) + '</option>'; }).join('');
  if (valorAtual) el.value = valorAtual;
}

function carregarFormularioDia() {
  const dia = document.getElementById('cfgPlanoDia').value;
  const item = (APP_STATE.planoSemanal || []).find(function(p) { return p['Dia da Semana'] === dia; }) || {};
  document.getElementById('cfgPlanoPrincipal').value = item['Instrumento Principal'] || 'Guitarra';
  document.getElementById('cfgPlanoSecundario').value = item['Instrumento Secundário'] || '';
  atualizarOpcoesPorInstrumento(item['Tipo de Sessão'], item['Setup Padrão'], item['Foco Bloco 5 min'], item['Foco Bloco 15 min'], item['Foco Bloco 10 min']);
}

function atualizarOpcoesPorInstrumento(tipoSalvo, setupSalvo, foco1Salvo, foco2Salvo, foco3Salvo) {
  const principal = document.getElementById('cfgPlanoPrincipal').value;
  const cfg = OPCOES_POR_INSTRUMENTO[principal] || {
    setup: ['Equipamento padrão'],
    tipos: ['Prática Guiada', 'Exploração Livre', 'Repertório'],
    foco1: ['Aquecimento'],
    foco2: ['Foco principal'],
    foco3: ['Improviso']
  };
  preencherSelectComValor('cfgPlanoTipo', cfg.tipos, tipoSalvo);
  preencherSelectComValor('cfgPlanoFoco1', cfg.foco1, foco1Salvo);
  preencherSelectComValor('cfgPlanoFoco2', cfg.foco2, foco2Salvo);
  preencherSelectComValor('cfgPlanoFoco3', cfg.foco3, foco3Salvo);
  atualizarSetupCheckboxes(setupSalvo);
}

function atualizarSetupCheckboxes(setupSalvoTexto) {
  const principal = document.getElementById('cfgPlanoPrincipal').value;
  const secundario = document.getElementById('cfgPlanoSecundario').value;
  let opcoes = [];
  if (OPCOES_POR_INSTRUMENTO[principal]) opcoes = opcoes.concat(OPCOES_POR_INSTRUMENTO[principal].setup);
  if (secundario && OPCOES_POR_INSTRUMENTO[secundario]) {
    OPCOES_POR_INSTRUMENTO[secundario].setup.forEach(function(item) {
      if (opcoes.indexOf(item) === -1) opcoes.push(item);
    });
  }
  const marcadosAtuais = typeof setupSalvoTexto === 'string'
    ? setupSalvoTexto.split(/[,+]/).map(function(s) { return s.trim(); }).filter(Boolean)
    : Array.from(document.querySelectorAll('.plano-setup-check:checked')).map(function(c) { return c.value; });
  marcadosAtuais.forEach(function(m) { if (opcoes.indexOf(m) === -1) opcoes.push(m); });

  document.getElementById('cfgPlanoSetupChecks').innerHTML = opcoes.map(function(item) {
    const checked = marcadosAtuais.indexOf(item) !== -1 ? ' checked' : '';
    return '<label class="check-item"><input type="checkbox" class="plano-setup-check" value="' + esc(item) + '"' + checked + '><span>' + esc(item) + '</span></label>';
  }).join('');
}

function renderizarInstrumentosGestao() {
  document.getElementById('listaInstrumentosGestao').innerHTML = (APP_STATE.instrumentos || []).map(function(inst) {
    return criarBlocoEdicaoInstrumento(inst['Nome'], inst['Ativo'], inst['Equipamento Padrão'], inst['Cor no Painel']);
  }).join('');
}

function criarBlocoEdicaoInstrumento(nome, ativo, equip, cor) {
  const corSegura = cor || '#facc15';
  const swatches = CORES_ESTUDIO.map(function(c) {
    return '<button type="button" class="swatch-dot ' + (c.toLowerCase() === corSegura.toLowerCase() ? 'selected' : '') + '" style="background:' + c + ';" data-cor="' + c + '" onclick="selecionarCorInstrumento(this)"></button>';
  }).join('');

  return '<div class="inst-edit-card" data-inst-row="1">' +
    '<div class="inst-header-row">' +
      '<button type="button" class="color-dot-btn" style="background:' + esc(corSegura) + ';" onclick="alternarPaletaCor(this)" title="Alterar cor"></button>' +
      '<input type="hidden" class="inst-cor" value="' + esc(corSegura) + '">' +
      '<input type="text" class="inst-nome" value="' + esc(nome || '') + '" placeholder="Nome do instrumento" style="flex:1;min-width:0;background:var(--surface-field);color:var(--text);border:1px solid var(--border-strong);border-radius:10px;padding:9px 12px;font-size:16px;">' +
      '<select class="inst-ativo inline-select" style="min-width:74px;">' +
        '<option value="Sim"' + (ativo !== 'Não' ? ' selected' : '') + '>Sim</option>' +
        '<option value="Não"' + (ativo === 'Não' ? ' selected' : '') + '>Não</option>' +
      '</select>' +
      '<button type="button" class="btn btn-xs btn-danger" onclick="removerLinhaInstrumento(this)" title="Remover instrumento">×</button>' +
    '</div>' +
    '<div class="color-palette-pop">' + swatches + '</div>' +
    '<div class="field" style="margin-bottom:0;">' +
      '<label>Equipamento Padrão</label>' +
      '<input type="text" class="inst-equip" value="' + esc(equip || '') + '" placeholder="Ex: Epiphone SG Special">' +
    '</div>' +
  '</div>';
}

function removerLinhaInstrumento(btn) {
  const card = btn.closest('[data-inst-row]');
  if (card) card.remove();
}

function alternarPaletaCor(btn) {
  const card = btn.closest('[data-inst-row]');
  card.querySelector('.color-palette-pop').classList.toggle('open');
}

function selecionarCorInstrumento(swatch) {
  const cor = swatch.getAttribute('data-cor');
  const card = swatch.closest('[data-inst-row]');
  card.querySelector('.inst-cor').value = cor;
  card.querySelector('.color-dot-btn').style.background = cor;
  card.querySelectorAll('.swatch-dot').forEach(function(s) { s.classList.toggle('selected', s === swatch); });
  card.querySelector('.color-palette-pop').classList.remove('open');
}

function adicionarLinhaInstrumento() {
  document.getElementById('listaInstrumentosGestao').insertAdjacentHTML('beforeend', criarBlocoEdicaoInstrumento('', 'Sim', '', '#facc15'));
}

function salvarBlocosGestao() {
  const btn = document.getElementById('btnSalvarBlocos');
  btn.disabled = true; btn.textContent = 'Salvando...';
  chamarApi('salvarConfigBlocos', {
      b1: document.getElementById('cfgBloco1').value,
      b2: document.getElementById('cfgBloco2').value,
      b3: document.getElementById('cfgBloco3').value
    })
    .then(function(res) {
      APP_STATE.configuracoes['BLOCO_1_MIN'] = res['BLOCO_1_MIN'];
      APP_STATE.configuracoes['BLOCO_2_MIN'] = res['BLOCO_2_MIN'];
      APP_STATE.configuracoes['BLOCO_3_MIN'] = res['BLOCO_3_MIN'];
      salvarCacheLocal();
      renderizarTudo(true);
      btn.disabled = false; btn.textContent = 'Salvar duração dos blocos';
      mostrarToast('Duração dos blocos atualizada');
    })
    .catch(function(e) {
      btn.disabled = false; btn.textContent = 'Salvar duração dos blocos';
      mostrarToast('Erro: ' + e.message);
    });
}

function salvarDesafioGestao() {
  const btn = document.getElementById('btnSalvarDesafio');
  btn.disabled = true; btn.textContent = 'Salvando...';
  const instMarcados = Array.from(document.querySelectorAll('.desafio-inst-check:checked')).map(function(c) { return c.value; });
  const rowIdx = document.getElementById('cfgDesafioRow').value;

  chamarApi('salvarDesafioMensal', {
      rowIndex: rowIdx,
      novo: !rowIdx,
      mesAno: document.getElementById('cfgDesafioData').value || APP_STATE.dataIso,
      status: document.getElementById('cfgDesafioStatus').value,
      titulo: document.getElementById('cfgDesafioTitulo').value.trim(),
      descricao: document.getElementById('cfgDesafioDesc').value.trim(),
      instrumentos: instMarcados.join(', ')
    })
    .then(function(novaLista) {
      APP_STATE.desafios = novaLista;
      APP_STATE.desafioAtual = novaLista.length ? novaLista[novaLista.length - 1] : null;
      salvarCacheLocal();
      renderizarTudo(false);
      btn.disabled = false; btn.textContent = 'Salvar desafio';
      mostrarToast('Desafio salvo');
    })
    .catch(function(e) {
      btn.disabled = false; btn.textContent = 'Salvar desafio';
      mostrarToast('Erro: ' + e.message);
    });
}

function salvarDiaGestao() {
  const btn = document.getElementById('btnSalvarDia');
  btn.disabled = true; btn.textContent = 'Salvando...';
  const setupMarcados = Array.from(document.querySelectorAll('.plano-setup-check:checked')).map(function(c) { return c.value; });
  const payload = {
    dia: document.getElementById('cfgPlanoDia').value,
    principal: document.getElementById('cfgPlanoPrincipal').value,
    secundario: document.getElementById('cfgPlanoSecundario').value,
    tipo: document.getElementById('cfgPlanoTipo').value,
    setup: setupMarcados.join(', '),
    foco1: document.getElementById('cfgPlanoFoco1').value,
    foco2: document.getElementById('cfgPlanoFoco2').value,
    foco3: document.getElementById('cfgPlanoFoco3').value
  };
  chamarApi('salvarPlanoDia', payload)
    .then(function(novoPlano) {
      APP_STATE.planoSemanal = novoPlano;
      salvarCacheLocal();
      renderizarTudo(false);
      btn.disabled = false; btn.textContent = 'Salvar dia da semana';
      mostrarToast('Plano de ' + payload.dia + ' atualizado');
    })
    .catch(function(e) {
      btn.disabled = false; btn.textContent = 'Salvar dia da semana';
      mostrarToast('Erro: ' + e.message);
    });
}

function salvarInstrumentosGestao() {
  const btn = document.getElementById('btnSalvarInstrumentos');
  btn.disabled = true; btn.textContent = 'Salvando...';
  const lista = [];
  document.querySelectorAll('[data-inst-row="1"]').forEach(function(card) {
    const nome = card.querySelector('.inst-nome').value.trim();
    if (nome) {
      lista.push({
        nome: nome,
        ativo: card.querySelector('.inst-ativo').value,
        equipamento: card.querySelector('.inst-equip').value.trim(),
        cor: card.querySelector('.inst-cor').value
      });
    }
  });
  chamarApi('salvarInstrumentos', { lista: lista })
    .then(function(novaLista) {
      APP_STATE.instrumentos = novaLista;
      salvarCacheLocal();
      renderizarTudo(false);
      btn.disabled = false; btn.textContent = 'Salvar lista de instrumentos';
      mostrarToast('Instrumentos atualizados');
    })
    .catch(function(e) {
      btn.disabled = false; btn.textContent = 'Salvar lista de instrumentos';
      mostrarToast('Erro: ' + e.message);
    });
}

function mostrarToast(texto, tipo) {
  const el = document.getElementById('toastMsg');
  if (!el) return;
  const msg = String(texto || '');
  let variante = tipo || '';
  if (!variante) {
    const low = msg.toLowerCase();
    if (low.startsWith('erro') || low.startsWith('falha') || low.indexOf('não foi possível') !== -1) {
      variante = 'error';
    } else if (low.indexOf('offline') !== -1 || low.indexOf('sem conexão') !== -1 || low.indexOf('sem internet') !== -1) {
      variante = 'warn';
    } else if (low.indexOf('salvo') !== -1 || low.indexOf('salva') !== -1 || low.indexOf('atualizad') !== -1 || low.indexOf('excluíd') !== -1 || low.indexOf('concluíd') !== -1 || low.indexOf('sincronizad') !== -1) {
      variante = 'success';
    }
  }
  el.className = 'toast' + (variante ? ' toast-' + variante : '');
  el.textContent = msg;
  el.style.display = 'block';
  clearTimeout(window.__toastTimer);
  const duracao = variante === 'error' ? 3800 : 2700;
  window.__toastTimer = setTimeout(function() { el.style.display = 'none'; }, duracao);
}

function confirmarAcao(mensagem, titulo, textoConfirmar) {
  return new Promise(function(resolve) {
    const modal = document.getElementById('confirmModal');
    const titleEl = document.getElementById('confirmModalTitle');
    const msgEl = document.getElementById('confirmModalMsg');
    const btnOk = document.getElementById('confirmModalOk');
    const btnCancel = document.getElementById('confirmModalCancel');
    if (!modal || !btnOk || !btnCancel) {
      resolve(window.confirm(mensagem));
      return;
    }

    titleEl.textContent = titulo || 'Confirmar ação';
    msgEl.textContent = mensagem || 'Deseja continuar?';
    btnOk.textContent = textoConfirmar || 'Confirmar';
    modal.classList.add('open');

    function fechar(resultado) {
      modal.classList.remove('open');
      btnOk.removeEventListener('click', onOk);
      btnCancel.removeEventListener('click', onCancel);
      modal.removeEventListener('click', onBackdrop);
      document.removeEventListener('keydown', onKey);
      resolve(resultado);
    }

    function onOk() { fechar(true); }
    function onCancel() { fechar(false); }
    function onBackdrop(e) { if (e.target === modal) fechar(false); }
    function onKey(e) { if (e.key === 'Escape') fechar(false); }

    btnOk.addEventListener('click', onOk);
    btnCancel.addEventListener('click', onCancel);
    modal.addEventListener('click', onBackdrop);
    document.addEventListener('keydown', onKey);
  });
}


// ==================== FASE 11: TRANSPOSICAO E CAPOTRASTE ====================
function parseTonalidade(tomStr) {
  if (!tomStr) return null;
  const m = String(tomStr).trim().match(/^([A-G])([#b]?)(m?)$/);
  if (!m) return null;
  const mapaFlat = { 'Db': 'C#', 'Eb': 'D#', 'Gb': 'F#', 'Ab': 'G#', 'Bb': 'A#' };
  let base = m[1] + m[2];
  if (mapaFlat[base]) base = mapaFlat[base];
  const idx = NOTAS_CROMATICAS.indexOf(base);
  if (idx === -1) return null;
  return { idx: idx, minor: m[3] === 'm' };
}

function formatarTonalidade(idx, minor) {
  const nomesPreferidos = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
  return nomesPreferidos[(idx + 12) % 12] + (minor ? 'm' : '');
}

function transporTonalidade(tomStr, semitons) {
  const p = parseTonalidade(tomStr);
  if (!p) return tomStr;
  return formatarTonalidade((p.idx + semitons + 120) % 12, p.minor);
}

function calcularShiftEntreTons(tomOrig, tomPrat) {
  const p1 = parseTonalidade(tomOrig);
  const p2 = parseTonalidade(tomPrat);
  if (!p1 || !p2) return 0;
  let diff = (p2.idx - p1.idx + 12) % 12;
  if (diff > 6) diff -= 12;
  return diff;
}

function calcularSugestoesCapo(tomStr) {
  const p = parseTonalidade(tomStr);
  if (!p) return [];
  const formas = p.minor
    ? [{ nome: 'Am', idx: 9 }, { nome: 'Em', idx: 4 }, { nome: 'Dm', idx: 2 }]
    : [{ nome: 'C', idx: 0 }, { nome: 'G', idx: 7 }, { nome: 'D', idx: 2 }, { nome: 'A', idx: 9 }, { nome: 'E', idx: 4 }];

  const opcoes = formas.map(function(f) {
    const casa = (p.idx - f.idx + 12) % 12;
    return { casa: casa, forma: f.nome };
  }).filter(function(o) {
    return o.casa <= 7;
  }).sort(function(a, b) {
    return a.casa - b.casa;
  });

  return opcoes.slice(0, 2).map(function(o) {
    return o.casa === 0 ? ('Sem capo (forma aberta de ' + o.forma + ')') : ('Capo casa ' + o.casa + ' (forma de ' + o.forma + ')');
  });
}

function ajustarTransposicaoMusica(btn) {
  const id = btn.getAttribute('data-id');
  const m = (APP_STATE.repertorio || []).find(function(item) { return item['ID Música'] === id; });
  if (!m) return;
  if (btn.getAttribute('data-reset') === '1') {
    TRANSP_POR_MUSICA[id] = 0;
  } else {
    const atual = TRANSP_POR_MUSICA.hasOwnProperty(id)
      ? TRANSP_POR_MUSICA[id]
      : calcularShiftEntreTons(m['Tonalidade'], m['Tom Prática'] || m['Tonalidade']);
    const delta = Number(btn.getAttribute('data-delta')) || 0;
    let novo = atual + delta;
    if (novo > 6) novo -= 12;
    if (novo < -6) novo += 12;
    TRANSP_POR_MUSICA[id] = novo;
  }
  renderizarRepertorio();
}

function salvarTransposicaoMusica(btn) {
  const id = btn.getAttribute('data-id');
  const tomPrat = btn.getAttribute('data-tom');
  const capo = btn.getAttribute('data-capo');
  btn.disabled = true; btn.textContent = 'Salvando...';

  chamarApi('atualizarTomCapoMusica', { idMusica: id, tomPratica: tomPrat, capo: capo })
    .then(function(listaAtualizada) {
      APP_STATE.repertorio = listaAtualizada;
      delete TRANSP_POR_MUSICA[id];
      salvarCacheLocal();
      renderizarRepertorio();
      mostrarToast('Tom de prática salvo (' + tomPrat + ')');
    })
    .catch(function(e) {
      btn.disabled = false; btn.textContent = 'Salvar tom';
      mostrarToast('Erro: ' + e.message);
    });
}

// ==================== FASE 11: ANALISE VOCAL AUTOMATIZADA (IA) ====================
function solicitarAnaliseAudio(btn) {
  const id = btn.getAttribute('data-id');
  btn.disabled = true;
  btn.textContent = 'Analisando áudio...';
  mostrarToast('Enviando áudio para análise técnica...');

  chamarApi('analisarAudioGemini', { idAudio: id })
    .then(function(listaAtualizada) {
      APP_STATE.audios = listaAtualizada;
      salvarCacheLocal();
      renderizarTimelineAudios();
      mostrarToast('Análise vocal concluída');
    })
    .catch(function(e) {
      btn.disabled = false;
      btn.textContent = 'Analisar voz (IA)';
      mostrarToast('Erro: ' + e.message);
    });
}

// ==================== FASE 11: GERADOR DE VOCALIZES ====================
const PADROES_VOCALIZE = {
  '5notas': { iv: [0, 2, 4, 5, 7, 5, 4, 2, 0], labels: ['1', '2', '3', '4', '5', '4', '3', '2', '1'] },
  'triade': { iv: [0, 4, 7, 4, 0], labels: ['1', '3', '5', '3', '1'] },
  'oitava': { iv: [0, 4, 7, 12, 7, 4, 0], labels: ['1', '3', '5', '8', '5', '3', '1'] },
  'quinta': { iv: [0, 7, 0], labels: ['1', '5', '1'] },
  '3notas': { iv: [0, 2, 4, 2, 0], labels: ['1', '2', '3', '2', '1'] }
};

function midiParaNomeNota(midi) {
  const n = NOTAS_CROMATICAS[midi % 12];
  const oct = Math.floor(midi / 12) - 1;
  return n + oct;
}

function popularSeletoresVocalize() {
  const elIni = document.getElementById('vocNotaInicio');
  const elFim = document.getElementById('vocNotaFim');
  if (!elIni || elIni.options.length > 0) return;

  let optsIni = '';
  for (let m = 40; m <= 60; m++) {
    optsIni += '<option value="' + m + '"' + (m === 48 ? ' selected' : '') + '>' + midiParaNomeNota(m) + '</option>';
  }
  elIni.innerHTML = optsIni;

  let optsFim = '';
  for (let m = 48; m <= 72; m++) {
    optsFim += '<option value="' + m + '"' + (m === 65 ? ' selected' : '') + '>' + midiParaNomeNota(m) + '</option>';
  }
  elFim.innerHTML = optsFim;
  atualizarVisualVocalize();
}

function sincronizarLimitesVocalize() {
  const ini = Number(document.getElementById('vocNotaInicio').value) || 48;
  const fim = Number(document.getElementById('vocNotaFim').value) || 65;
  if (fim < ini) document.getElementById('vocNotaFim').value = String(ini);
  if (!VOC_RODANDO) {
    VOC_ROOT_ATUAL = ini;
    atualizarVisualVocalize();
  }
}

function definirBpmVocalize(val) {
  VOC_BPM = Math.max(60, Math.min(160, Number(val) || 105));
  document.getElementById('vocBpmLabel').textContent = VOC_BPM + ' BPM';
}

function atualizarVisualVocalize() {
  const pad = PADROES_VOCALIZE[document.getElementById('vocPadrao').value] || PADROES_VOCALIZE['5notas'];
  document.getElementById('vocTomAtual').textContent = midiParaNomeNota(VOC_ROOT_ATUAL);
  document.getElementById('vocDegreesRow').innerHTML = pad.labels.map(function(lb, idx) {
    return '<span class="voc-deg-pill ' + (idx === VOC_STEP_IDX ? 'active' : '') + '">' + lb + '</span>';
  }).join('');
}

function tocarAcordeGuiaVocalize() {
  garantirAudioCtx();
  const now = AUDIO_CTX.currentTime + 0.03;
  [0, 4, 7].forEach(function(iv) {
    tocarNotaSynth(VOC_ROOT_ATUAL + iv, now, 0.75, 0.14);
  });
}

function deslocarTomVocalize(delta) {
  VOC_ROOT_ATUAL = Math.max(36, Math.min(76, VOC_ROOT_ATUAL + delta));
  VOC_STEP_IDX = -1;
  atualizarVisualVocalize();
  tocarAcordeGuiaVocalize();
}

function alternarVocalize() {
  if (VOC_RODANDO) {
    VOC_RODANDO = false;
    if (VOC_TIMER_ID) { clearTimeout(VOC_TIMER_ID); VOC_TIMER_ID = null; }
    document.getElementById('btnVocToggle').textContent = 'Retomar vocalize';
    document.getElementById('vocProgressoPill').textContent = 'Pausado';
    atualizarWakeLock();
  } else {
    garantirAudioCtx();
    const ini = Number(document.getElementById('vocNotaInicio').value) || 48;
    const fim = Number(document.getElementById('vocNotaFim').value) || 65;
    if (VOC_STEP_IDX === -1) {
      VOC_ROOT_ATUAL = Math.max(ini, Math.min(fim, VOC_ROOT_ATUAL || ini));
      VOC_DIR_ATUAL = 1;
    }
    VOC_RODANDO = true;
    document.getElementById('btnVocToggle').textContent = 'Pausar';
    document.getElementById('vocProgressoPill').textContent = 'Em execução';
    atualizarWakeLock();
    executarPassoVocalize();
  }
}

function pararVocalize() {
  VOC_RODANDO = false;
  if (VOC_TIMER_ID) { clearTimeout(VOC_TIMER_ID); VOC_TIMER_ID = null; }
  VOC_ROOT_ATUAL = Number(document.getElementById('vocNotaInicio').value) || 48;
  VOC_DIR_ATUAL = 1;
  VOC_STEP_IDX = -1;
  document.getElementById('btnVocToggle').textContent = 'Iniciar vocalize';
  document.getElementById('vocProgressoPill').textContent = 'Pronto';
  atualizarVisualVocalize();
  atualizarWakeLock();
}

function executarPassoVocalize() {
  if (!VOC_RODANDO) return;
  const pad = PADROES_VOCALIZE[document.getElementById('vocPadrao').value] || PADROES_VOCALIZE['5notas'];
  const ini = Number(document.getElementById('vocNotaInicio').value) || 48;
  const fim = Number(document.getElementById('vocNotaFim').value) || 65;
  const modoDir = document.getElementById('vocDirecao').value;
  const beatMs = (60 / VOC_BPM) * 1000;

  if (VOC_STEP_IDX === -1) {
    tocarAcordeGuiaVocalize();
    atualizarVisualVocalize();
    VOC_STEP_IDX = 0;
    VOC_TIMER_ID = setTimeout(executarPassoVocalize, Math.max(550, beatMs * 1.4));
    return;
  }

  if (VOC_STEP_IDX < pad.iv.length) {
    const midi = VOC_ROOT_ATUAL + pad.iv[VOC_STEP_IDX];
    const ehUltima = VOC_STEP_IDX === pad.iv.length - 1;
    tocarNotaSynth(midi, AUDIO_CTX.currentTime + 0.02, (beatMs / 1000) * (ehUltima ? 1.4 : 0.92), 0.22);
    atualizarVisualVocalize();
    VOC_STEP_IDX++;
    VOC_TIMER_ID = setTimeout(executarPassoVocalize, ehUltima ? beatMs * 1.5 : beatMs);
    return;
  }

  // Finished pattern in current key -> advance root
  VOC_STEP_IDX = -1;
  if (modoDir === 'fixo') {
    VOC_TIMER_ID = setTimeout(executarPassoVocalize, beatMs * 0.8);
    return;
  }

  const maxPad = Math.max.apply(null, pad.iv);
  const limiteRoot = Math.max(ini, fim - maxPad);

  if (VOC_DIR_ATUAL === 1) {
    if (VOC_ROOT_ATUAL < limiteRoot) {
      VOC_ROOT_ATUAL++;
    } else if (modoDir === 'subir_descer' && VOC_ROOT_ATUAL > ini) {
      VOC_DIR_ATUAL = -1;
      VOC_ROOT_ATUAL--;
    } else {
      pararVocalize();
      mostrarToast('Vocalize concluído');
      return;
    }
  } else {
    if (VOC_ROOT_ATUAL > ini) {
      VOC_ROOT_ATUAL--;
    } else {
      pararVocalize();
      mostrarToast('Vocalize concluído');
      return;
    }
  }

  VOC_TIMER_ID = setTimeout(executarPassoVocalize, beatMs * 0.6);
}

// ==================== FASE 11: MONITOR DE AFINACAO VOCAL ====================
async function alternarAfinadorVocal() {
  if (TUNER_ATIVO) {
    pararAfinadorVocal();
    return;
  }

  const errEl = document.getElementById('tunerErrorMsg');
  errEl.style.display = 'none';
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    errEl.textContent = 'Este navegador não disponibiliza acesso ao microfone.';
    errEl.style.display = 'block';
    return;
  }

  try {
    garantirAudioCtx();
    TUNER_STREAM = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }
    });
    TUNER_SOURCE = AUDIO_CTX.createMediaStreamSource(TUNER_STREAM);
    TUNER_ANALYSER = AUDIO_CTX.createAnalyser();
    TUNER_ANALYSER.fftSize = 2048;
    TUNER_SOURCE.connect(TUNER_ANALYSER);

    TUNER_ATIVO = true;
    TUNER_HISTORY = [];
    document.getElementById('btnTunerToggle').textContent = 'Desativar microfone';
    document.getElementById('btnTunerToggle').classList.remove('btn-primary');
    document.getElementById('btnTunerToggle').classList.add('btn-danger');
    document.getElementById('tunerStatusPill').textContent = 'Ouvindo';
    atualizarWakeLock();
    atualizarLoopAfinador();
  } catch (e) {
    errEl.textContent = 'Permissão de microfone recusada ou bloqueada pelo navegador (' + e.message + ').';
    errEl.style.display = 'block';
  }
}

function pararAfinadorVocal() {
  TUNER_ATIVO = false;
  if (TUNER_RAF_ID) { cancelAnimationFrame(TUNER_RAF_ID); TUNER_RAF_ID = null; }
  if (TUNER_STREAM) {
    TUNER_STREAM.getTracks().forEach(function(t) { t.stop(); });
    TUNER_STREAM = null;
  }
  TUNER_SOURCE = null;
  TUNER_ANALYSER = null;
  document.getElementById('btnTunerToggle').textContent = 'Ativar microfone';
  document.getElementById('btnTunerToggle').classList.remove('btn-danger');
  document.getElementById('btnTunerToggle').classList.add('btn-primary');
  document.getElementById('tunerStatusPill').textContent = 'Inativo';
  document.getElementById('tunerNoteDisplay').textContent = '--';
  document.getElementById('tunerNoteDisplay').className = 'tuner-note';
  document.getElementById('tunerHzDisplay').textContent = '-- Hz';
  document.getElementById('tunerCentsDisplay').textContent = 'Aguardando som';
  document.getElementById('tunerNeedle').style.left = '50%';
  atualizarWakeLock();
}

let TUNER_BUF = null;
let TUNER_CORRS = null;
let TUNER_LAST_FRAME_MS = 0;
let TUNER_PITCH_WINDOW = [];

function detectarPitchAutocorrelacao(buf, sampleRate) {
  const size = buf.length;
  let rms = 0;
  for (let i = 0; i < size; i++) rms += buf[i] * buf[i];
  rms = Math.sqrt(rms / size);
  if (rms < 0.015) return -1;

  const minLag = Math.floor(sampleRate / 1000); // ~1000 Hz
  const maxLag = Math.floor(sampleRate / 70);   // ~70 Hz
  let bestOffset = -1;
  let bestCorr = 0;
  if (!TUNER_CORRS || TUNER_CORRS.length < maxLag + 1) {
    TUNER_CORRS = new Float32Array(maxLag + 1);
  }
  const corrs = TUNER_CORRS;

  for (let lag = minLag; lag <= maxLag; lag++) {
    let sum = 0;
    let norm1 = 0;
    let norm2 = 0;
    for (let i = 0; i < size - lag; i++) {
      const a = buf[i];
      const b = buf[i + lag];
      sum += a * b;
      norm1 += a * a;
      norm2 += b * b;
    }
    const denom = Math.sqrt(norm1 * norm2);
    const corr = denom > 0 ? sum / denom : 0;
    corrs[lag] = corr;
    if (corr > bestCorr) {
      bestCorr = corr;
      bestOffset = lag;
    }
  }

  if (bestCorr < 0.82 || bestOffset <= minLag || bestOffset >= maxLag) return -1;

  // Parabolic interpolation around peak
  const y1 = corrs[bestOffset - 1];
  const y2 = corrs[bestOffset];
  const y3 = corrs[bestOffset + 1];
  const shift = (y3 - y1) / (2 * (2 * y2 - y1 - y3) || 1);
  const exactLag = bestOffset + (isFinite(shift) ? Math.max(-0.5, Math.min(0.5, shift)) : 0);
  return sampleRate / exactLag;
}

function atualizarLoopAfinador(timestamp) {
  if (!TUNER_ATIVO || !TUNER_ANALYSER) return;

  const agora = timestamp || performance.now();
  if (agora - TUNER_LAST_FRAME_MS < 66) {
    TUNER_RAF_ID = requestAnimationFrame(atualizarLoopAfinador);
    return;
  }
  TUNER_LAST_FRAME_MS = agora;

  if (!TUNER_BUF || TUNER_BUF.length !== TUNER_ANALYSER.fftSize) {
    TUNER_BUF = new Float32Array(TUNER_ANALYSER.fftSize);
  }
  TUNER_ANALYSER.getFloatTimeDomainData(TUNER_BUF);
  const freqBruta = detectarPitchAutocorrelacao(TUNER_BUF, AUDIO_CTX.sampleRate);

  if (freqBruta > 0) {
    TUNER_PITCH_WINDOW.push(freqBruta);
    if (TUNER_PITCH_WINDOW.length > 3) TUNER_PITCH_WINDOW.shift();
    const ordenadas = TUNER_PITCH_WINDOW.slice().sort(function(a, b) { return a - b; });
    const freq = ordenadas[Math.floor(ordenadas.length / 2)];

    const midiFloat = 69 + 12 * (Math.log(freq / 440) / Math.log(2));
    const midiRound = Math.round(midiFloat);
    const cents = Math.round((midiFloat - midiRound) * 100);
    const absCents = Math.abs(cents);
    const nomeNota = midiParaNomeNota(midiRound);

    const noteEl = document.getElementById('tunerNoteDisplay');
    noteEl.textContent = nomeNota;
    noteEl.className = 'tuner-note ' + (absCents <= 10 ? 'in-tune' : (absCents <= 25 ? 'close-tune' : 'off-tune'));

    document.getElementById('tunerHzDisplay').textContent = freq.toFixed(1) + ' Hz';
    document.getElementById('tunerCentsDisplay').textContent = absCents <= 6 ? 'Afinado' : ((cents > 0 ? '+' : '') + cents + ' cents');

    const pct = Math.max(2, Math.min(98, 50 + cents));
    const needle = document.getElementById('tunerNeedle');
    needle.style.left = pct + '%';
    needle.style.background = absCents <= 10 ? '#22c55e' : (absCents <= 25 ? '#facc15' : '#ef4444');

    TUNER_HISTORY.push(Math.max(-50, Math.min(50, cents)));
    if (TUNER_HISTORY.length > 40) TUNER_HISTORY.shift();
    const pts = TUNER_HISTORY.map(function(c, i) {
      const x = Math.round((i / 39) * 320);
      const y = Math.round(23 - (c / 50) * 19);
      return x + ',' + y;
    }).join(' ');
    document.getElementById('tunerTraceLine').setAttribute('points', pts);
  } else if (TUNER_PITCH_WINDOW.length) {
    TUNER_PITCH_WINDOW = [];
  }

  TUNER_RAF_ID = requestAnimationFrame(atualizarLoopAfinador);
}

document.addEventListener('DOMContentLoaded', iniciarApp);

// ==================== SETLISTS SALVOS (SHOWS E ENSAIOS) ====================
let SETLIST_EDITOR_IDS = [];

function popularSelectMusicasSetlist() {
  const sel = document.getElementById('setlistAddMusicaSelect');
  if (!sel) return;
  const lista = (APP_STATE && APP_STATE.repertorio) ? APP_STATE.repertorio.slice() : [];
  lista.sort(function(a, b) { return String(a['Título'] || '').localeCompare(String(b['Título'] || '')); });
  if (!lista.length) {
    sel.innerHTML = '<option value="">Cadastre músicas no repertório primeiro</option>';
    return;
  }
  sel.innerHTML = lista.map(function(m) {
    return '<option value="' + esc(m['ID Música']) + '">' + esc(m['Título']) + (m['Artista'] ? ' — ' + esc(m['Artista']) : '') + '</option>';
  }).join('');
}

function alternarDrawerSetlist() {
  const drawer = document.getElementById('drawerSetlist');
  const btn = document.getElementById('btnToggleSetlistDrawer');
  if (!drawer) return;
  const abriu = !drawer.classList.contains('open');
  drawer.classList.toggle('open', abriu);
  if (btn) btn.textContent = abriu ? 'Fechar' : '+ Novo setlist';
  if (abriu) {
    popularSelectMusicasSetlist();
    renderizarEditorSetlist();
  }
}

function cancelarEdicaoSetlist() {
  document.getElementById('setlistIdEdit').value = '';
  document.getElementById('setlistNome').value = '';
  document.getElementById('setlistDesc').value = '';
  SETLIST_EDITOR_IDS = [];
  renderizarEditorSetlist();
  const drawer = document.getElementById('drawerSetlist');
  if (drawer) drawer.classList.remove('open');
  const btn = document.getElementById('btnToggleSetlistDrawer');
  if (btn) btn.textContent = '+ Novo setlist';
}

function adicionarMusicaAoSetlistEditor() {
  const sel = document.getElementById('setlistAddMusicaSelect');
  const id = sel ? sel.value : '';
  if (!id) return;
  if (SETLIST_EDITOR_IDS.indexOf(id) !== -1) {
    mostrarToast('Essa música já está neste setlist', 'warn');
    return;
  }
  SETLIST_EDITOR_IDS.push(id);
  renderizarEditorSetlist();
}

function moverMusicaSetlistEditor(idx, delta) {
  const novo = idx + delta;
  if (novo < 0 || novo >= SETLIST_EDITOR_IDS.length) return;
  const tmp = SETLIST_EDITOR_IDS[idx];
  SETLIST_EDITOR_IDS[idx] = SETLIST_EDITOR_IDS[novo];
  SETLIST_EDITOR_IDS[novo] = tmp;
  renderizarEditorSetlist();
}

function removerMusicaSetlistEditor(idx) {
  SETLIST_EDITOR_IDS.splice(idx, 1);
  renderizarEditorSetlist();
}

let SETLIST_DRAG_IDX = null;

function reordenarSetlistEditor(fromIdx, toIdx) {
  if (fromIdx === null || toIdx === null || fromIdx === toIdx) return;
  if (fromIdx < 0 || fromIdx >= SETLIST_EDITOR_IDS.length || toIdx < 0 || toIdx >= SETLIST_EDITOR_IDS.length) return;
  const item = SETLIST_EDITOR_IDS.splice(fromIdx, 1)[0];
  SETLIST_EDITOR_IDS.splice(toIdx, 0, item);
  renderizarEditorSetlist();
}

function vincularDragSetlistEditor(box) {
  const rows = box.querySelectorAll('.setlist-song-row');
  rows.forEach(function(row) {
    const idx = Number(row.getAttribute('data-idx'));

    // Desktop Mouse Drag & Drop
    row.addEventListener('dragstart', function(e) {
      SETLIST_DRAG_IDX = idx;
      row.classList.add('dragging');
      if (e.dataTransfer) {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', String(idx));
      }
    });
    row.addEventListener('dragend', function() {
      SETLIST_DRAG_IDX = null;
      box.querySelectorAll('.setlist-song-row').forEach(function(r) { r.classList.remove('dragging', 'drag-over'); });
    });
    row.addEventListener('dragover', function(e) {
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
      box.querySelectorAll('.setlist-song-row').forEach(function(r) { r.classList.remove('drag-over'); });
      if (SETLIST_DRAG_IDX !== idx) row.classList.add('drag-over');
    });
    row.addEventListener('drop', function(e) {
      e.preventDefault();
      const from = SETLIST_DRAG_IDX !== null ? SETLIST_DRAG_IDX : Number(e.dataTransfer && e.dataTransfer.getData('text/plain'));
      SETLIST_DRAG_IDX = null;
      reordenarSetlistEditor(from, idx);
    });

    // Touch Drag & Drop (iPad / Celular)
    let touchTargetIdx = null;
    row.addEventListener('touchstart', function(e) {
      if (e.target && e.target.closest('button')) return;
      SETLIST_DRAG_IDX = idx;
      touchTargetIdx = idx;
      row.classList.add('dragging');
    }, { passive: true });

    row.addEventListener('touchmove', function(e) {
      if (SETLIST_DRAG_IDX === null) return;
      const touch = e.touches && e.touches[0];
      if (!touch) return;
      e.preventDefault();
      const el = document.elementFromPoint(touch.clientX, touch.clientY);
      const overRow = el ? el.closest('.setlist-song-row') : null;
      box.querySelectorAll('.setlist-song-row').forEach(function(r) { r.classList.remove('drag-over'); });
      if (overRow && box.contains(overRow)) {
        touchTargetIdx = Number(overRow.getAttribute('data-idx'));
        if (touchTargetIdx !== SETLIST_DRAG_IDX) overRow.classList.add('drag-over');
      }
    }, { passive: false });

    row.addEventListener('touchend', function() {
      if (SETLIST_DRAG_IDX === null) return;
      const from = SETLIST_DRAG_IDX;
      const to = touchTargetIdx;
      SETLIST_DRAG_IDX = null;
      touchTargetIdx = null;
      box.querySelectorAll('.setlist-song-row').forEach(function(r) { r.classList.remove('dragging', 'drag-over'); });
      if (to !== null && to !== from) reordenarSetlistEditor(from, to);
    });
  });
}

function renderizarEditorSetlist() {
  const box = document.getElementById('setlistEditorLista');
  if (!box) return;
  if (!SETLIST_EDITOR_IDS.length) {
    box.innerHTML = '<p style="font-size:12.5px;color:var(--muted);">Nenhuma música na sequência ainda. Selecione acima e clique em + Inserir.</p>';
    return;
  }
  const rep = (APP_STATE && APP_STATE.repertorio) ? APP_STATE.repertorio : [];
  box.innerHTML = '<div style="font-size:11.5px;color:var(--muted);margin-bottom:4px;">Arraste os blocos para reordenar (ou use ▲ ▼):</div>' +
    SETLIST_EDITOR_IDS.map(function(id, idx) {
      const m = rep.find(function(x) { return x['ID Música'] === id; });
      const rotulo = m ? (m['Título'] + (m['Artista'] ? ' — ' + m['Artista'] : '')) : id;
      return '<div class="setlist-song-row" draggable="true" data-idx="' + idx + '">' +
        '<span class="drag-handle" title="Arraste para mover">⋮⋮</span>' +
        '<span class="pill pill-accent">' + (idx + 1) + '</span>' +
        '<span class="setlist-song-title">' + esc(rotulo) + '</span>' +
        '<div style="display:flex;gap:4px;">' +
          '<button type="button" class="btn btn-xs" onclick="moverMusicaSetlistEditor(' + idx + ',-1)" title="Subir">▲</button>' +
          '<button type="button" class="btn btn-xs" onclick="moverMusicaSetlistEditor(' + idx + ',1)" title="Descer">▼</button>' +
          '<button type="button" class="btn btn-xs btn-danger" onclick="removerMusicaSetlistEditor(' + idx + ')" title="Remover">×</button>' +
        '</div>' +
      '</div>';
    }).join('');
  vincularDragSetlistEditor(box);
}

function salvarSetlistEditor() {
  const nome = (document.getElementById('setlistNome').value || '').trim();
  if (!nome) { mostrarToast('Informe o nome do setlist', 'warn'); return; }
  if (!SETLIST_EDITOR_IDS.length) { mostrarToast('Adicione pelo menos 1 música ao setlist', 'warn'); return; }

  const btn = document.getElementById('btnSalvarSetlist');
  btn.disabled = true; btn.textContent = 'Salvando...';

  const payload = {
    idSetlist: document.getElementById('setlistIdEdit').value || '',
    nome: nome,
    descricao: (document.getElementById('setlistDesc').value || '').trim(),
    musicasIds: SETLIST_EDITOR_IDS.slice()
  };

  chamarApi('salvarSetlist', payload)
    .then(function(lista) {
      APP_STATE.setlists = lista;
      salvarCacheLocal();
      btn.disabled = false; btn.textContent = 'Salvar setlist';
      cancelarEdicaoSetlist();
      renderizarSetlistsSalvos();
      mostrarToast('Setlist salvo na nuvem', 'success');
    })
    .catch(function(e) {
      btn.disabled = false; btn.textContent = 'Salvar setlist';
      mostrarToast('Erro: ' + e.message, 'error');
    });
}

function editarSetlistSalvo(idSetlist) {
  const s = (APP_STATE.setlists || []).find(function(x) { return x.idSetlist === idSetlist; });
  if (!s) return;
  document.getElementById('setlistIdEdit').value = s.idSetlist;
  document.getElementById('setlistNome').value = s.nome || '';
  document.getElementById('setlistDesc').value = s.descricao || '';
  SETLIST_EDITOR_IDS = Array.isArray(s.musicasIds) ? s.musicasIds.slice() : [];
  popularSelectMusicasSetlist();
  renderizarEditorSetlist();
  document.getElementById('drawerSetlist').classList.add('open');
  document.getElementById('btnToggleSetlistDrawer').textContent = 'Fechar';
  document.getElementById('cardSetlistsSalvos').scrollIntoView({ behavior: 'smooth' });
}

async function excluirSetlistSalvo(idSetlist) {
  const ok = await confirmarAcao('Excluir este setlist salvo?', 'Excluir setlist', 'Excluir');
  if (!ok) return;
  const snapshot = (APP_STATE.setlists || []).slice();
  APP_STATE.setlists = snapshot.filter(function(s) { return s.idSetlist !== idSetlist; });
  renderizarSetlistsSalvos();
  mostrarToast('Setlist excluído', 'success');

  chamarApi('excluirSetlist', { idSetlist: idSetlist })
    .then(function(lista) {
      APP_STATE.setlists = lista;
      salvarCacheLocal();
      renderizarSetlistsSalvos();
    })
    .catch(function(e) {
      APP_STATE.setlists = snapshot;
      renderizarSetlistsSalvos();
      mostrarToast('Erro: ' + e.message, 'error');
    });
}

function iniciarEnsaioSetlist(idSetlist) {
  const s = (APP_STATE.setlists || []).find(function(x) { return x.idSetlist === idSetlist; });
  if (!s || !Array.isArray(s.musicasIds)) return;
  const rep = APP_STATE.repertorio || [];
  const seq = s.musicasIds.map(function(id) {
    return rep.find(function(m) { return m['ID Música'] === id; });
  }).filter(Boolean);
  if (!seq.length) {
    mostrarToast('Nenhuma música válida encontrada neste setlist', 'warn');
    return;
  }
  abrirModoEnsaio(seq);
}

function renderizarSetlistsSalvos() {
  const box = document.getElementById('listaSetlistsSalvos');
  if (!box) return;
  const lista = (APP_STATE && Array.isArray(APP_STATE.setlists)) ? APP_STATE.setlists : [];
  if (!lista.length) {
    box.innerHTML = '<p style="font-size:13px;color:var(--muted);margin-top:6px;">Nenhum setlist salvo ainda. Clique em <strong>+ Novo setlist</strong> para montar a sequência de um show ou ensaio.</p>';
    return;
  }
  const rep = APP_STATE.repertorio || [];
  box.innerHTML = '<div class="setlist-list">' + lista.map(function(s) {
    const titulos = (s.musicasIds || []).map(function(id, i) {
      const m = rep.find(function(x) { return x['ID Música'] === id; });
      return m ? ((i + 1) + '. ' + m['Título']) : null;
    }).filter(Boolean);
    const preview = titulos.slice(0, 4).join(' • ') + (titulos.length > 4 ? ' +' + (titulos.length - 4) : '');
    return '<div class="setlist-card">' +
      '<div class="row-between">' +
        '<div>' +
          '<strong style="font-size:15px;">' + esc(s.nome) + '</strong>' +
          (s.descricao ? '<div style="font-size:12px;color:var(--muted);">' + esc(s.descricao) + '</div>' : '') +
        '</div>' +
        '<span class="pill pill-accent">' + titulos.length + (titulos.length === 1 ? ' música' : ' músicas') + '</span>' +
      '</div>' +
      (preview ? '<div style="font-size:12.5px;color:var(--text-soft);">' + esc(preview) + '</div>' : '') +
      '<div class="row-wrap">' +
        '<button type="button" class="btn btn-primary btn-xs" onclick="abrirFolhaSetlist(\'' + esc(s.idSetlist) + '\')">📋 Folha de Palco</button>' +
        '<button type="button" class="btn btn-xs" onclick="iniciarEnsaioSetlist(\'' + esc(s.idSetlist) + '\')">▶ Modo Ensaio</button>' +
        '<button type="button" class="btn btn-xs" onclick="editarSetlistSalvo(\'' + esc(s.idSetlist) + '\')">Editar ordem</button>' +
        '<button type="button" class="btn btn-xs btn-danger" onclick="excluirSetlistSalvo(\'' + esc(s.idSetlist) + '\')">Excluir</button>' +
      '</div>' +
    '</div>';
  }).join('') + '</div>';
}

// ==================== FOLHA DE PALCO (SETLIST COMPLETO DE BANDA) ====================
let FOLHA_SETLIST_ATUAL_ID = null;

function abrirFolhaSetlist(idSetlist) {
  const s = (APP_STATE.setlists || []).find(function(x) { return x.idSetlist === idSetlist; });
  if (!s) return;
  FOLHA_SETLIST_ATUAL_ID = idSetlist;
  const rep = APP_STATE.repertorio || [];
  const musicas = (s.musicasIds || []).map(function(id) {
    return rep.find(function(m) { return m['ID Música'] === id; });
  }).filter(Boolean);

  document.getElementById('bandSetlistTitle').textContent = s.nome || 'Setlist';
  document.getElementById('bandSetlistSub').textContent =
    musicas.length + (musicas.length === 1 ? ' música' : ' músicas') +
    (s.descricao ? ' • ' + s.descricao : '') +
    ' • Toque em qualquer música para abrir a cifra';

  const body = document.getElementById('bandSetlistBody');
  if (!musicas.length) {
    body.innerHTML = '<p style="color:#a1a1aa;">Nenhuma música neste setlist.</p>';
  } else {
    body.innerHTML = musicas.map(function(m, idx) {
      const tom = m['Tom Prática'] || m['Tonalidade'] || '';
      const bpm = m['BPM Atual'] || m['BPM'] || '';
      const capo = m['Capo'] || '';
      const prog = lerProgressoMemorizacao(m['ID Música']);
      const badge = calcularNivelMemorizacao(prog);
      const temCifra = Boolean(m['Cifra Texto'] && m['Cifra Texto'].trim());
      return '<button type="button" class="band-setlist-row" onclick="abrirModalCifra(\'' + esc(m['ID Música']) + '\')">' +
        '<span class="band-setlist-num">' + String(idx + 1).padStart(2, '0') + '</span>' +
        '<div class="band-setlist-main">' +
          '<div class="band-setlist-song">' + esc(m['Título']) + '</div>' +
          '<div class="band-setlist-artist">' + esc(m['Artista'] || 'Artista não informado') + (capo ? ' • ' + esc(capo) : '') + '</div>' +
        '</div>' +
        '<div class="band-setlist-meta">' +
          (tom ? '<span class="pill pill-accent">' + esc(tom) + '</span>' : '') +
          (bpm ? '<span class="pill">' + esc(bpm) + ' BPM</span>' : '') +
          (badge.nivel >= 3 ? '<span class="pill" style="background:rgba(34,197,94,0.18);color:#4ade80;">' + esc(badge.rotulo) + '</span>' : '') +
          '<span class="pill" style="opacity:' + (temCifra ? '1' : '0.55') + ';">' + (temCifra ? '📄 Cifra' : '+ Cifra') + '</span>' +
        '</div>' +
      '</button>';
    }).join('');
  }

  document.getElementById('bandSetlistOverlay').classList.add('open');
  document.body.style.overflow = 'hidden';
}

function fecharFolhaSetlist() {
  document.getElementById('bandSetlistOverlay').classList.remove('open');
  if (!STAGE_ATIVO) document.body.style.overflow = '';
}

function irParaModoEnsaioDaFolha() {
  const id = FOLHA_SETLIST_ATUAL_ID;
  fecharFolhaSetlist();
  if (id) iniciarEnsaioSetlist(id);
}

// ==================== CIFRA INTEGRADA + MEMORIZAÇÃO + FUNÇÕES HARMÔNICAS + PROTOCOLO ====================
const MEM_PROGRESS_KEY = 'PALCOLAB_MEMORIZACAO_V1';
let CIFRA_MODAL_ID = null;
let CIFRA_MODAL_SEMITONS = 0;
let CIFRA_AUTOSCROLL_ID = null;
let CIFRA_CHORD_MODE = 'all';   // 'all' | 'half' | 'none'
let CIFRA_LYRIC_MODE = 'all';   // 'all' | 'start' | 'none'
let CIFRA_FUNC_MODE = 0;        // 0: Off | 1: Acorde (Grau) | 2: Só Grau
let CIFRA_TELA_FECHADA = false;
let CIFRA_PEEK_TIMER = null;
let CIFRA_ESPIADAS_SESSAO = 0;

function lerMapaMemorizacao() {
  try { return JSON.parse(localStorage.getItem(MEM_PROGRESS_KEY) || '{}') || {}; } catch (e) { return {}; }
}

function hojeIsoLocal() {
  if (APP_STATE && APP_STATE.dataIso) return APP_STATE.dataIso;
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function diasDesdeIso(isoStr) {
  if (!isoStr || !/^\d{4}-\d{2}-\d{2}$/.test(isoStr)) return null;
  const t1 = Date.parse(isoStr + 'T00:00:00Z');
  const t2 = Date.parse(hojeIsoLocal() + 'T00:00:00Z');
  if (isNaN(t1) || isNaN(t2)) return null;
  return Math.max(0, Math.floor((t2 - t1) / 86400000));
}

function lerProgressoMemorizacao(idMusica) {
  const m = (APP_STATE && APP_STATE.repertorio || []).find(function(x) { return x['ID Música'] === idMusica; });
  const local = lerMapaMemorizacao()[idMusica] || {};
  const stepsStr = (m && m['Mem Steps']) ? String(m['Mem Steps']) : '';
  const hasCloud = Boolean(m && ((m['Mem Nivel'] || 0) > 0 || m['Mem Ultima Vez'] || (m['Mem Passadas'] || 0) > 0 || (m['Mem Costuras'] || 0) > 0 || (stepsStr && stepsStr !== '000')));
  if (hasCloud) {
    return {
      nivel: Number(m['Mem Nivel']) || 0,
      ultimaVez: m['Mem Ultima Vez'] || '',
      intervaloDias: Number(m['Mem Intervalo Dias']) || 0,
      passadasLimpas: Number(m['Mem Passadas']) || 0,
      costuras: Number(m['Mem Costuras']) || 0,
      step1: stepsStr.charAt(0) === '1',
      step2: stepsStr.charAt(1) === '1',
      step3: stepsStr.charAt(2) === '1'
    };
  }
  return {
    nivel: Number(local.nivel) || 0,
    ultimaVez: local.ultimaVez || '',
    intervaloDias: Number(local.intervaloDias) || 0,
    passadasLimpas: Number(local.passadasLimpas) || 0,
    costuras: Number(local.costuras) || 0,
    step1: Boolean(local.step1),
    step2: Boolean(local.step2),
    step3: Boolean(local.step3)
  };
}

function calcularNivelMemorizacao(prog) {
  const p = prog || {};
  const steps = (p.step1 ? 1 : 0) + (p.step2 ? 1 : 0) + (p.step3 ? 1 : 0);
  const passadas = Number(p.passadasLimpas) || 0;
  const costuras = Number(p.costuras) || 0;
  const intervalo = Number(p.intervaloDias) || 0;

  if (passadas >= 2 && intervalo >= 7 && steps === 3 && costuras >= 5) {
    return { nivel: 4, rotulo: '🏆 Pronta pro Palco' };
  }
  if (passadas >= 1 && steps === 3 && costuras >= 5) {
    return { nivel: 3, rotulo: '🙈 Tela Fechada' };
  }
  if (costuras >= 5 && steps >= 2) {
    return { nivel: 2, rotulo: '🪡 Costurada' };
  }
  if (steps >= 1 || costuras >= 1 || passadas >= 1) {
    return { nivel: 1, rotulo: '🧩 Desmontada' };
  }
  return { nivel: 0, rotulo: '📖 Explorando' };
}

function calcularSaudeMemoria(prog) {
  if (!prog || !prog.ultimaVez) {
    return { estado: 'novo', dias: null, restantes: null, classe: '', curto: '', texto: '' };
  }
  const dias = diasDesdeIso(prog.ultimaVez);
  if (dias === null) return { estado: 'novo', dias: null, restantes: null, classe: '', curto: '', texto: '' };
  const intervalo = Math.max(1, Number(prog.intervaloDias) || 3);
  const restantes = intervalo - dias;
  if (restantes > 1) {
    return { estado: 'ok', dias: dias, restantes: restantes, classe: 'mem-health-ok', curto: '🟢 ' + dias + 'd', texto: '🟢 Forte (há ' + dias + 'd • próx. em ' + restantes + 'd)' };
  }
  if (restantes >= 0) {
    return { estado: 'warn', dias: dias, restantes: restantes, classe: 'mem-health-warn', curto: '🟡 Revisar', texto: '🟡 Esfriando (há ' + dias + 'd • revisar hoje)' };
  }
  return { estado: 'due', dias: dias, restantes: restantes, classe: 'mem-health-due', curto: '🔴 ' + dias + 'd', texto: '🔴 Risco de branco (há ' + dias + 'd sem tocar)' };
}

function salvarProgressoMemorizacaoObj(idMusica, obj) {
  const badge = calcularNivelMemorizacao(obj);
  const stepsStr = (obj.step1 ? '1' : '0') + (obj.step2 ? '1' : '0') + (obj.step3 ? '1' : '0');
  const finalObj = {
    nivel: badge.nivel,
    ultimaVez: obj.ultimaVez || '',
    intervaloDias: Number(obj.intervaloDias) || 0,
    passadasLimpas: Number(obj.passadasLimpas) || 0,
    costuras: Math.min(5, Math.max(0, Number(obj.costuras) || 0)),
    step1: Boolean(obj.step1),
    step2: Boolean(obj.step2),
    step3: Boolean(obj.step3)
  };
  try {
    const mapa = lerMapaMemorizacao();
    mapa[idMusica] = finalObj;
    localStorage.setItem(MEM_PROGRESS_KEY, JSON.stringify(mapa));
  } catch (e) {}

  const m = (APP_STATE && APP_STATE.repertorio || []).find(function(x) { return x['ID Música'] === idMusica; });
  if (m) {
    m['Mem Nivel'] = finalObj.nivel;
    m['Mem Ultima Vez'] = finalObj.ultimaVez;
    m['Mem Intervalo Dias'] = finalObj.intervaloDias;
    m['Mem Passadas'] = finalObj.passadasLimpas;
    m['Mem Costuras'] = finalObj.costuras;
    m['Mem Steps'] = stepsStr;
    salvarCacheLocal();
  }

  chamarApi('salvarMemorizacaoMusica', {
    idMusica: idMusica,
    memNivel: finalObj.nivel,
    memUltimaVez: finalObj.ultimaVez,
    memIntervaloDias: finalObj.intervaloDias,
    memPassadas: finalObj.passadasLimpas,
    memCosturas: finalObj.costuras,
    memSteps: stepsStr
  }).catch(function() {});

  renderizarManutencaoMemoria();
  renderizarResumoMemoriaRepertorio();
}

function renderizarManutencaoMemoria() {
  const box = document.getElementById('manutencaoMemoriaBox');
  if (!box || !APP_STATE || !Array.isArray(APP_STATE.repertorio)) return;

  const candidatas = APP_STATE.repertorio.map(function(m) {
    const prog = lerProgressoMemorizacao(m['ID Música']);
    const saude = calcularSaudeMemoria(prog);
    const badge = calcularNivelMemorizacao(prog);
    return { m: m, prog: prog, saude: saude, badge: badge };
  }).filter(function(item) {
    return item.saude.estado === 'due' || item.saude.estado === 'warn';
  }).sort(function(a, b) {
    return (a.saude.restantes || 0) - (b.saude.restantes || 0);
  });

  if (!candidatas.length) {
    box.style.display = 'none';
    box.innerHTML = '';
    return;
  }

  box.style.display = 'block';
  const top3 = candidatas.slice(0, 3);
  box.innerHTML =
    '<div class="card card-subtle">' +
      '<div class="row-between" style="margin-bottom:8px;flex-wrap:wrap;">' +
        '<div class="label" style="margin:0;">🧠 Manutenção de Memória (Revisão Espaçada)</div>' +
        '<span class="pill mem-health-warn">' + candidatas.length + (candidatas.length === 1 ? ' música para revisar' : ' músicas para revisar') + '</span>' +
      '</div>' +
      '<div class="setlist-list" style="margin-top:0;">' +
        top3.map(function(item) {
          const m = item.m;
          return '<div class="setlist-song-row" style="cursor:default;touch-action:auto;">' +
            '<div style="flex:1;min-width:0;">' +
              '<strong style="font-size:13.5px;display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + esc(m['Título']) + (m['Artista'] ? ' — ' + esc(m['Artista']) : '') + '</strong>' +
              '<span style="font-size:11.5px;color:var(--muted);">' + esc(item.saude.texto) + ' • ' + esc(item.badge.rotulo) + '</span>' +
            '</div>' +
            '<button type="button" class="btn btn-primary btn-xs" onclick="abrirTreinoColdStart(\'' + esc(m['ID Música']) + '\')">Tocar a frio</button>' +
          '</div>';
        }).join('') +
      '</div>' +
    '</div>';
}

function abrirTreinoColdStart(idMusica) {
  abrirTelaTreinoMusica(idMusica, true);
}

function renderizarResumoMemoriaRepertorio() {
  const bar = document.getElementById('repMemoriaResumoBar');
  if (!bar || !APP_STATE || !Array.isArray(APP_STATE.repertorio)) return;
  let prontas = 0, emTreino = 0, revisar = 0;
  APP_STATE.repertorio.forEach(function(m) {
    const prog = lerProgressoMemorizacao(m['ID Música']);
    const badge = calcularNivelMemorizacao(prog);
    const saude = calcularSaudeMemoria(prog);
    if (badge.nivel >= 4) prontas++;
    else if (badge.nivel >= 1) emTreino++;
    if (saude.estado === 'due' || saude.estado === 'warn') revisar++;
  });
  if (!prontas && !emTreino && !revisar) {
    bar.style.display = 'none';
    return;
  }
  bar.style.display = 'flex';
  bar.innerHTML =
    '<strong style="color:var(--text);">Memória do Repertório:</strong>' +
    '<span class="pill mem-health-ok">🏆 ' + prontas + ' prontas pro palco</span>' +
    '<span class="pill">🧩 ' + emTreino + ' em treino</span>' +
    (revisar ? '<span class="pill mem-health-warn">🟡 ' + revisar + ' para revisar hoje</span>' : '');
}

const CHORD_TOKEN_RE = /^[A-G](?:#|b)?(?:m|maj|min|dim|aug|sus|add|M)?[0-9]*(?:\([#b0-9,+]+\))?(?:\/[A-G](?:#|b)?)?$/;
const CHORD_INLINE_RE = /(^|[\s|(\[])([A-G](?:#|b)?(?:m|maj|min|dim|aug|sus|add|M)?[0-9]*(?:\([#b0-9,+]+\))?(?:\/[A-G](?:#|b)?)?)(?=$|[\s|)\],])/g;

function ehLinhaDeAcordes(linha) {
  const tokens = String(linha || '').trim().split(/\s+/).filter(Boolean);
  if (!tokens.length) return false;
  let acordesCount = 0;
  tokens.forEach(function(tk) {
    const limpo = tk.replace(/^[(\[|]+|[)\]|,]+$/g, '');
    if (limpo && CHORD_TOKEN_RE.test(limpo)) acordesCount++;
  });
  return (acordesCount / tokens.length) >= 0.5;
}

function ehCabecalhoSecaoCifra(linha) {
  const t = String(linha || '').trim();
  if (!t) return false;
  if (/^\[.+\]$/.test(t)) return true;
  return /^(intro|verso|estrofe|refr[aã]o|ponte|solo|final|outro|pr[eé]-refr[aã]o|interl[uú]dio|parte\s+\d)/i.test(t) && t.length <= 36;
}

function calcularFuncaoHarmonica(acorde, tomBase) {
  if (!tomBase) return '';
  const tomParsed = parseTonalidade(tomBase);
  if (!tomParsed) return '';
  const m = String(acorde || '').trim().match(/^([A-G][#b]?)(.*)$/);
  if (!m) return '';
  const mapaFlat = { 'Db': 'C#', 'Eb': 'D#', 'Gb': 'F#', 'Ab': 'G#', 'Bb': 'A#' };
  const raizNorm = mapaFlat[m[1]] || m[1];
  const idxAc = NOTAS_CROMATICAS.indexOf(raizNorm);
  if (idxAc === -1) return '';
  const dist = (idxAc - tomParsed.idx + 12) % 12;
  const sufixo = m[2] || '';
  const ehMenor = /^m(?!aj)/i.test(sufixo) && !/^M/.test(sufixo);
  const ehDim = /dim|°|m7\(b5\)/i.test(sufixo);

  const grausMaior = ['I', 'bII', 'II', 'bIII', 'III', 'IV', '#IV', 'V', 'bVI', 'VI', 'bVII', 'VII'];
  const grausMenor = ['I', 'bII', 'II', 'bIII', 'III', 'IV', '#IV', 'V', 'bVI', 'VI', 'bVII', 'VII'];
  let rom = (tomParsed.minor ? grausMenor : grausMaior)[dist] || '';
  if (!rom) return '';
  if (ehDim) return rom.toLowerCase() + '°';
  if (ehMenor) return rom.toLowerCase();
  return rom;
}

function obterTomAtualCifra(m, textoTransposto, semitonsOverride) {
  const shift = typeof semitonsOverride === 'number' ? semitonsOverride : CIFRA_MODAL_SEMITONS;
  const tomOrig = (m && (m['Tom Prática'] || m['Tonalidade'])) || '';
  if (tomOrig) {
    const p = parseTonalidade(tomOrig);
    if (p) return formatarTonalidade(p.idx + shift, p.minor);
  }
  const linhas = String(textoTransposto || '').split('\n');
  for (let i = 0; i < linhas.length; i++) {
    if (ehLinhaDeAcordes(linhas[i])) {
      const tk = linhas[i].trim().split(/\s+/)[0].replace(/^[(\[|]+|[)\]|,]+$/g, '');
      const m1 = tk.match(/^([A-G][#b]?)(m?)/);
      if (m1) return m1[1] + (m1[2] || '');
    }
  }
  return '';
}

function transporAcordeToken(acorde, semitons) {
  if (!semitons) return acorde;
  const mapaFlat = { 'Db': 'C#', 'Eb': 'D#', 'Gb': 'F#', 'Ab': 'G#', 'Bb': 'A#' };
  const nomes = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
  return acorde.replace(/^([A-G][#b]?)(.*?)(\/([A-G][#b]?))?$/, function(_all, raiz, sufixo, _barraGrupo, baixo) {
    function shift(nota) {
      const norm = mapaFlat[nota] || nota;
      const idx = NOTAS_CROMATICAS.indexOf(norm);
      if (idx === -1) return nota;
      return nomes[(idx + semitons % 12 + 12) % 12];
    }
    return shift(raiz) + (sufixo || '') + (baixo ? '/' + shift(baixo) : '');
  });
}

function transporTextoCifra(texto, semitons) {
  if (!texto || !semitons) return texto || '';
  return String(texto).split('\n').map(function(linha) {
    if (!ehLinhaDeAcordes(linha)) return linha;
    return linha.replace(CHORD_INLINE_RE, function(_m, pre, ac) {
      return pre + transporAcordeToken(ac, semitons);
    });
  }).join('\n');
}

function destacarAcordesHtml(texto, opcoes) {
  const opts = opcoes || {};
  const chordMode = opts.chordMode || 'all';
  const lyricMode = opts.lyricMode || 'all';
  const funcMode = opts.funcMode || 0;
  const tomBase = opts.tomBase || '';
  let chordCounter = 0;

  const linhasOut = [];
  String(texto || '').split('\n').forEach(function(linha) {
    const ehAcorde = ehLinhaDeAcordes(linha);
    const ehSecao = ehCabecalhoSecaoCifra(linha);
    const vazia = linha.trim() === '';

    if (ehAcorde) {
      if (chordMode === 'none') return;
      const escapedLine = esc(linha);
      const htmlLinha = escapedLine.replace(CHORD_INLINE_RE, function(_m, pre, ac) {
        chordCounter++;
        const grau = funcMode > 0 ? calcularFuncaoHarmonica(ac, tomBase) : '';
        const rotuloVisivel = (funcMode === 2 && grau)
          ? grau
          : (ac + (funcMode === 1 && grau ? '<span class="cifra-func">(' + esc(grau) + ')</span>' : ''));
        if (chordMode === 'half' && (chordCounter % 2 === 0)) {
          const textoRevelado = (funcMode === 2 && grau) ? grau : (ac + (grau ? ' (' + grau + ')' : ''));
          return pre + '<span class="cifra-chord-hidden" data-reveal="' + esc(textoRevelado) + '" onclick="revelarElementoCifra(this)" title="Toque para espiar">?</span>';
        }
        return pre + '<span class="cifra-chord">' + rotuloVisivel + '</span>';
      });
      linhasOut.push(htmlLinha);
      return;
    }

    if (vazia || ehSecao) {
      linhasOut.push(ehSecao ? '<strong style="color:var(--accent-text);">' + esc(linha) + '</strong>' : '');
      return;
    }

    if (lyricMode === 'none') return;
    if (lyricMode === 'start') {
      const leading = (linha.match(/^\s*/) || [''])[0];
      const palavras = linha.trim().split(/\s+/);
      if (palavras.length <= 3) {
        linhasOut.push(esc(linha));
      } else {
        const inicio = palavras.slice(0, 3).join(' ');
        const resto = palavras.slice(3).join(' ');
        linhasOut.push(esc(leading + inicio + ' ') + '<span class="cifra-lyric-hidden" onclick="revelarElementoCifra(this)" title="Toque para revelar">' + esc(resto) + '</span>');
      }
      return;
    }

    linhasOut.push(esc(linha));
  });

  return linhasOut.join('\n');
}

let TREINO_MUSICA_ID = '';
let TREINO_AUTOSCROLL_ID = null;
let TREINO_UNDO_SNAPSHOT = null;
let TREINO_UNDO_TIMER = null;

function revelarElementoCifra(el) {
  if (!el || el.classList.contains('revealed')) return;
  el.classList.add('revealed');
  if (el.hasAttribute('data-reveal')) {
    el.textContent = el.getAttribute('data-reveal');
  }
  CIFRA_ESPIADAS_SESSAO++;
  atualizarUIPainelProtocolo();
}

function definirModoAcordesCifra(modo) {
  CIFRA_CHORD_MODE = modo;
  document.querySelectorAll('#treinoMusicaOverlay [data-chord-mode]').forEach(function(b) {
    b.classList.toggle('btn-primary', b.getAttribute('data-chord-mode') === modo);
  });
  renderizarConteudoTreino();
}

function definirModoLetraCifra(modo) {
  CIFRA_LYRIC_MODE = modo;
  document.querySelectorAll('#treinoMusicaOverlay [data-lyric-mode]').forEach(function(b) {
    b.classList.toggle('btn-primary', b.getAttribute('data-lyric-mode') === modo);
  });
  renderizarConteudoTreino();
}

function alternarFuncaoHarmonicaCifra() {
  CIFRA_FUNC_MODE = (CIFRA_FUNC_MODE + 1) % 3;
  const btn = document.getElementById('btnTreinoFuncao');
  if (btn) {
    btn.textContent = CIFRA_FUNC_MODE === 0 ? 'I-IV-V: Off' : (CIFRA_FUNC_MODE === 1 ? 'I-IV-V: Junto' : 'I-IV-V: Só Graus');
    btn.classList.toggle('btn-primary', CIFRA_FUNC_MODE > 0);
  }
  renderizarConteudoTreino();
}

function obterMissaoTutor(prog) {
  const badge = calcularNivelMemorizacao(prog);
  if (badge.nivel === 0) {
    return {
      acao: 'mapear',
      texto: 'Mapeie o esqueleto harmônico (I-IV-V) e comece pelo Separe para Juntar.',
      btn: 'Aplicar I-IV-V: Junto'
    };
  }
  if (badge.nivel === 1) {
    return {
      acao: 'dificuldade',
      texto: 'Aumente a dificuldade (Acordes 50% + Letra Início) e faça 5x nas Costuras.',
      btn: 'Aplicar 50% + Início'
    };
  }
  if (badge.nivel === 2) {
    return {
      acao: 'tela_fechada',
      texto: 'Recuperação ativa: feche a tela e tente tocar do início ao fim com ≤ 1 espiada.',
      btn: 'Iniciar Tela Fechada'
    };
  }
  return {
    acao: 'cold_start',
    texto: 'Manutenção a frio (Cold Start): toque sem aquecer e marque se saiu limpa ou se travou.',
    btn: 'Iniciar Teste a Frio'
  };
}

function aplicarMissaoHojeCifra() {
  if (!TREINO_MUSICA_ID) return;
  const prog = lerProgressoMemorizacao(TREINO_MUSICA_ID);
  const missao = obterMissaoTutor(prog);
  if (missao.acao === 'mapear') {
    CIFRA_FUNC_MODE = 1;
    const btnF = document.getElementById('btnTreinoFuncao');
    if (btnF) { btnF.textContent = 'I-IV-V: Junto'; btnF.classList.add('btn-primary'); }
    definirModoAcordesCifra('all');
    definirModoLetraCifra('all');
    alternarTelaFechadaCifra(false);
    mostrarToast('Modo Mapeamento ativado (I-IV-V: Junto)', 'success');
  } else if (missao.acao === 'dificuldade') {
    definirModoAcordesCifra('half');
    definirModoLetraCifra('start');
    alternarTelaFechadaCifra(false);
    mostrarToast('Modo Dificuldade Gradual (50% acordes + Início da letra)', 'success');
  } else {
    alternarTelaFechadaCifra(true);
    mostrarToast('Tela Fechada ativada — toque de memória!', 'success');
  }
}

function atualizarUIPainelProtocolo() {
  if (!TREINO_MUSICA_ID) return;
  const prog = lerProgressoMemorizacao(TREINO_MUSICA_ID);
  const badge = calcularNivelMemorizacao(prog);
  const saude = calcularSaudeMemoria(prog);
  const missao = obterMissaoTutor(prog);

  const mb = document.getElementById('treinoMasteryBadge');
  if (mb) {
    mb.textContent = badge.rotulo;
    mb.style.display = 'inline-flex';
  }
  const sbTop = document.getElementById('treinoSaudeBadge');
  if (sbTop) {
    if (saude.curto) {
      sbTop.textContent = saude.curto;
      sbTop.className = 'pill ' + saude.classe;
      sbTop.style.display = 'inline-flex';
    } else {
      sbTop.style.display = 'none';
    }
  }
  const tutorTxt = document.getElementById('protoTutorTexto');
  const tutorBtn = document.getElementById('btnAplicarMissaoTutor');
  const saudeBadge = document.getElementById('protoSaudeBadge');
  if (tutorTxt) tutorTxt.textContent = missao.texto;
  if (tutorBtn) tutorBtn.textContent = missao.btn;
  if (saudeBadge) {
    if (saude.curto) {
      saudeBadge.textContent = saude.curto;
      saudeBadge.className = 'pill ' + saude.classe;
      saudeBadge.style.display = 'inline-flex';
    } else {
      saudeBadge.style.display = 'none';
    }
  }

  const s1 = document.getElementById('protoStep1');
  const s2 = document.getElementById('protoStep2');
  const s3 = document.getElementById('protoStep3');
  if (s1) s1.checked = Boolean(prog.step1);
  if (s2) s2.checked = Boolean(prog.step2);
  if (s3) s3.checked = Boolean(prog.step3);

  const cBadge = document.getElementById('protoCosturaBadge');
  if (cBadge) cBadge.textContent = (prog.costuras || 0) + ' / 5';

  const eBadge = document.getElementById('protoEspiadasBadge');
  if (eBadge) eBadge.textContent = CIFRA_ESPIADAS_SESSAO + (CIFRA_ESPIADAS_SESSAO === 1 ? ' espiada' : ' espiadas');

  const btnTela = document.getElementById('btnTelaFechada');
  if (btnTela) btnTela.textContent = CIFRA_TELA_FECHADA ? '👁️ Abrir Tela' : '🙈 Fechar Tela';
}

function salvarProgressoProtocolo() {
  if (!TREINO_MUSICA_ID) return;
  const prog = lerProgressoMemorizacao(TREINO_MUSICA_ID);
  prog.step1 = Boolean(document.getElementById('protoStep1') && document.getElementById('protoStep1').checked);
  prog.step2 = Boolean(document.getElementById('protoStep2') && document.getElementById('protoStep2').checked);
  prog.step3 = Boolean(document.getElementById('protoStep3') && document.getElementById('protoStep3').checked);
  if (!prog.ultimaVez) {
    prog.ultimaVez = hojeIsoLocal();
    prog.intervaloDias = Math.max(1, prog.intervaloDias || 1);
  }
  salvarProgressoMemorizacaoObj(TREINO_MUSICA_ID, prog);
  atualizarUIPainelProtocolo();
  renderizarHomeStudio();
}

function incrementarCosturaProtocolo() {
  if (!TREINO_MUSICA_ID) return;
  const prog = lerProgressoMemorizacao(TREINO_MUSICA_ID);
  prog.costuras = Math.min(5, (prog.costuras || 0) + 1);
  prog.ultimaVez = hojeIsoLocal();
  if (!prog.intervaloDias) prog.intervaloDias = 2;
  salvarProgressoMemorizacaoObj(TREINO_MUSICA_ID, prog);
  atualizarUIPainelProtocolo();
  renderizarHomeStudio();
  if (prog.costuras === 5) mostrarToast('Costura concluída 5/5! Emenda dominada.', 'success');
}

function zerarCosturaProtocolo() {
  if (!TREINO_MUSICA_ID) return;
  const prog = lerProgressoMemorizacao(TREINO_MUSICA_ID);
  prog.costuras = 0;
  salvarProgressoMemorizacaoObj(TREINO_MUSICA_ID, prog);
  atualizarUIPainelProtocolo();
}

function alternarTelaFechadaCifra(forcar) {
  CIFRA_TELA_FECHADA = forcar !== undefined ? forcar : !CIFRA_TELA_FECHADA;
  clearTimeout(CIFRA_PEEK_TIMER);
  const curtain = document.getElementById('treinoBlackoutCurtain');
  if (curtain) curtain.style.display = CIFRA_TELA_FECHADA ? 'flex' : 'none';
  if (CIFRA_TELA_FECHADA) pararAutoScrollTreino();
  atualizarUIPainelProtocolo();
}

function espiarTelaFechada(ms) {
  const curtain = document.getElementById('treinoBlackoutCurtain');
  if (!curtain) return;
  CIFRA_ESPIADAS_SESSAO++;
  atualizarUIPainelProtocolo();
  curtain.style.display = 'none';
  clearTimeout(CIFRA_PEEK_TIMER);
  CIFRA_PEEK_TIMER = setTimeout(function() {
    if (CIFRA_TELA_FECHADA) curtain.style.display = 'flex';
  }, ms || 3500);
}

function registrarPassadaMemorizacao(limpa) {
  if (!TREINO_MUSICA_ID) return;
  const prog = lerProgressoMemorizacao(TREINO_MUSICA_ID);
  const ehLimpa = limpa !== false;
  const escada = [1, 3, 7, 14, 30, 60];
  prog.ultimaVez = hojeIsoLocal();

  if (ehLimpa) {
    prog.passadasLimpas = (prog.passadasLimpas || 0) + 1;
    const atual = Number(prog.intervaloDias) || 0;
    const proximo = escada.find(function(d) { return d > atual; }) || 60;
    prog.intervaloDias = proximo;
    salvarProgressoMemorizacaoObj(TREINO_MUSICA_ID, prog);
    alternarTelaFechadaCifra(false);
    atualizarUIPainelProtocolo();
    renderizarRepertorio();
    renderizarHomeStudio();
    mostrarToast('Passada limpa registrada! Próxima revisão em ' + proximo + ' dias.', 'success');
  } else {
    prog.intervaloDias = 2;
    salvarProgressoMemorizacaoObj(TREINO_MUSICA_ID, prog);
    alternarTelaFechadaCifra(false);
    atualizarUIPainelProtocolo();
    renderizarRepertorio();
    renderizarHomeStudio();
    mostrarToast('Revisão agendada para daqui a 2 dias — foque nas costuras!', 'warn');
  }
}

async function zerarProgressoMusicaTreino() {
  if (!TREINO_MUSICA_ID) return;
  const ok = await confirmarAcao(
    'Isso vai zerar completamente o nível de domínio, passadas limpas, costuras, etapas e agenda de revisão desta música. Você poderá reverter logo em seguida se fizer por engano.',
    'Zerar registros da música',
    'Zerar tudo'
  );
  if (!ok) return;

  const progAtual = lerProgressoMemorizacao(TREINO_MUSICA_ID);
  TREINO_UNDO_SNAPSHOT = {
    idMusica: TREINO_MUSICA_ID,
    prog: Object.assign({}, progAtual)
  };

  const zerado = {
    step1: false,
    step2: false,
    step3: false,
    costuras: 0,
    passadasLimpas: 0,
    ultimaVez: '',
    intervaloDias: 0
  };
  CIFRA_ESPIADAS_SESSAO = 0;
  salvarProgressoMemorizacaoObj(TREINO_MUSICA_ID, zerado);
  alternarTelaFechadaCifra(false);
  atualizarUIPainelProtocolo();
  renderizarRepertorio();
  renderizarHomeStudio();

  const banner = document.getElementById('treinoUndoBanner');
  if (banner) banner.style.display = 'flex';
  clearTimeout(TREINO_UNDO_TIMER);
  TREINO_UNDO_TIMER = setTimeout(function() {
    if (banner) banner.style.display = 'none';
    TREINO_UNDO_SNAPSHOT = null;
  }, 15000);
}

function reverterZerarMusicaTreino() {
  if (!TREINO_UNDO_SNAPSHOT) return;
  clearTimeout(TREINO_UNDO_TIMER);
  salvarProgressoMemorizacaoObj(TREINO_UNDO_SNAPSHOT.idMusica, TREINO_UNDO_SNAPSHOT.prog);
  TREINO_UNDO_SNAPSHOT = null;
  const banner = document.getElementById('treinoUndoBanner');
  if (banner) banner.style.display = 'none';
  atualizarUIPainelProtocolo();
  renderizarRepertorio();
  renderizarHomeStudio();
  mostrarToast('Registros de treino restaurados!', 'success');
}

function registrarTreinoMemorizacaoDiario() {
  const m = (APP_STATE.repertorio || []).find(function(x) { return x['ID Música'] === TREINO_MUSICA_ID; });
  if (!m) return;
  const prog = lerProgressoMemorizacao(TREINO_MUSICA_ID);
  const badge = calcularNivelMemorizacao(prog);
  const payload = {
    idSessao: '',
    data: (APP_STATE && APP_STATE.dataIso) ? APP_STATE.dataIso : new Date().toISOString().slice(0, 10),
    instrumento: 'Violão',
    minutos: 15,
    tipoRegistro: 'Repertório',
    sensacao: CIFRA_ESPIADAS_SESSAO <= 2 ? 'Fluindo' : 'Oscilando',
    idAulaRef: '',
    musicaOuApp: m['Título'] + (m['Artista'] ? ' — ' + m['Artista'] : ''),
    bpm: m['BPM Atual'] || m['BPM'] || '',
    anotacoes: 'Treino de Memorização (' + badge.rotulo + '): ' + CIFRA_ESPIADAS_SESSAO + ' espiadas, costuras ' + (prog.costuras || 0) + '/5, passadas limpas: ' + (prog.passadasLimpas || 0) + '.'
  };
  chamarApi('salvarPratica', payload)
    .then(function(lista) {
      APP_STATE.diarioCompleto = lista;
      salvarCacheLocal();
      renderizarHomeStudio();
      renderizarDiarioRecente();
      renderizarDashboardEvolucao();
      mostrarToast('Treino de memorização salvo no Diário!', 'success');
    })
    .catch(function(e) {
      mostrarToast('Erro ao salvar no Diário: ' + e.message, 'error');
    });
}

function renderizarConteudoTreino() {
  const m = (APP_STATE.repertorio || []).find(function(x) { return x['ID Música'] === TREINO_MUSICA_ID; });
  if (!m) return;
  const view = document.getElementById('treinoCifraArea');
  if (!view) return;
  const raw = m['Cifra Texto'] || '';
  const tomAtual = obterTomAtualCifra(m, raw, 0);

  if (!raw.trim()) {
    view.innerHTML = '<div style="white-space:normal;color:var(--text-soft);font-family:inherit;line-height:1.6;max-width:520px;">' +
      '<p style="margin-bottom:10px;">Esta música ainda não tem cifra colada no PalcoLab.</p>' +
      '<p style="margin-bottom:12px;">Abra <strong>Ver Cifra</strong> para colar a cifra uma única vez — depois disso, você poderá ocultar acordes/letra, ver funções harmônicas (I-IV-V) e praticar com Tela Fechada.</p>' +
      '<button type="button" class="btn btn-primary btn-sm" onclick="abrirModalCifra(\'' + esc(TREINO_MUSICA_ID) + '\');alternarEdicaoCifraModal(true);">✎ Colar cifra agora</button>' +
    '</div>';
    return;
  }

  view.innerHTML = destacarAcordesHtml(raw, {
    chordMode: CIFRA_CHORD_MODE,
    lyricMode: CIFRA_LYRIC_MODE,
    funcMode: CIFRA_FUNC_MODE,
    tomBase: tomAtual
  });
}

function pararAutoScrollTreino() {
  if (TREINO_AUTOSCROLL_ID) {
    clearInterval(TREINO_AUTOSCROLL_ID);
    TREINO_AUTOSCROLL_ID = null;
  }
  const btn = document.getElementById('btnTreinoAutoScroll');
  if (btn) btn.textContent = '▶ Rolagem';
}

function alternarAutoScrollTreino() {
  if (TREINO_AUTOSCROLL_ID) {
    pararAutoScrollTreino();
    return;
  }
  const view = document.getElementById('treinoCifraArea');
  const btn = document.getElementById('btnTreinoAutoScroll');
  if (btn) btn.textContent = '⏸ Pausar';
  TREINO_AUTOSCROLL_ID = setInterval(function() {
    if (!view) return;
    view.scrollTop += 1;
    if (view.scrollTop + view.clientHeight >= view.scrollHeight - 2) {
      pararAutoScrollTreino();
    }
  }, 55);
}

function abrirTelaTreinoMusica(idMusica, iniciarTelaFechada) {
  const m = (APP_STATE.repertorio || []).find(function(x) { return x['ID Música'] === idMusica; });
  if (!m) return;
  TREINO_MUSICA_ID = idMusica;
  CIFRA_ESPIADAS_SESSAO = 0;
  CIFRA_TELA_FECHADA = Boolean(iniciarTelaFechada);
  clearTimeout(CIFRA_PEEK_TIMER);
  clearTimeout(TREINO_UNDO_TIMER);
  TREINO_UNDO_SNAPSHOT = null;
  pararAutoScrollTreino();

  const banner = document.getElementById('treinoUndoBanner');
  if (banner) banner.style.display = 'none';

  document.getElementById('treinoModalTitle').textContent = m['Título'] || 'Treino';
  document.getElementById('treinoModalSub').textContent = [m['Artista'], m['Tom Prática'] || m['Tonalidade'], m['Capo']].filter(Boolean).join(' • ');

  const btnF = document.getElementById('btnTreinoFuncao');
  if (btnF) {
    btnF.textContent = CIFRA_FUNC_MODE === 0 ? 'I-IV-V: Off' : (CIFRA_FUNC_MODE === 1 ? 'I-IV-V: Junto' : 'I-IV-V: Só Graus');
    btnF.classList.toggle('btn-primary', CIFRA_FUNC_MODE > 0);
  }
  document.querySelectorAll('#treinoMusicaOverlay [data-chord-mode]').forEach(function(b) {
    b.classList.toggle('btn-primary', b.getAttribute('data-chord-mode') === CIFRA_CHORD_MODE);
  });
  document.querySelectorAll('#treinoMusicaOverlay [data-lyric-mode]').forEach(function(b) {
    b.classList.toggle('btn-primary', b.getAttribute('data-lyric-mode') === CIFRA_LYRIC_MODE);
  });

  const curtain = document.getElementById('treinoBlackoutCurtain');
  if (curtain) curtain.style.display = CIFRA_TELA_FECHADA ? 'flex' : 'none';

  atualizarUIPainelProtocolo();
  renderizarConteudoTreino();
  document.getElementById('treinoMusicaOverlay').classList.add('open');
}

function fecharTelaTreinoMusica() {
  pararAutoScrollTreino();
  clearTimeout(CIFRA_PEEK_TIMER);
  CIFRA_TELA_FECHADA = false;
  const curtain = document.getElementById('treinoBlackoutCurtain');
  if (curtain) curtain.style.display = 'none';
  document.getElementById('treinoMusicaOverlay').classList.remove('open');
}

function renderizarConteudoCifraModal() {
  const m = (APP_STATE.repertorio || []).find(function(x) { return x['ID Música'] === CIFRA_MODAL_ID; });
  if (!m) return;
  const view = document.getElementById('cifraViewArea');
  const pill = document.getElementById('cifraModalSemitons');
  const raw = m['Cifra Texto'] || '';
  const transposta = transporTextoCifra(raw, CIFRA_MODAL_SEMITONS);
  const tomAtual = obterTomAtualCifra(m, transposta);

  if (pill) {
    pill.textContent = CIFRA_MODAL_SEMITONS === 0
      ? (tomAtual ? 'Tom: ' + tomAtual : 'Tom original')
      : ((tomAtual ? tomAtual + ' (' : '') + (CIFRA_MODAL_SEMITONS > 0 ? '+' : '') + CIFRA_MODAL_SEMITONS + ' st' + (tomAtual ? ')' : ''));
  }

  if (!raw.trim()) {
    view.innerHTML = '<div style="white-space:normal;color:var(--text-soft);font-family:inherit;line-height:1.6;">' +
      '<p style="margin-bottom:10px;">Esta música ainda não tem cifra salva dentro do PalcoLab.</p>' +
      '<p style="margin-bottom:12px;">Clique em <strong>✎ Editar</strong> acima para colar a cifra (do Cifra Club ou das suas anotações). Depois de colar 1 vez, ela fica salva offline para leitura, Modo Ensaio e Tela de Treino!</p>' +
      '<button type="button" class="btn btn-primary btn-sm" onclick="alternarEdicaoCifraModal(true)">✎ Colar cifra agora</button>' +
    '</div>';
    return;
  }

  view.innerHTML = destacarAcordesHtml(transposta, {
    chordMode: 'all',
    lyricMode: 'all',
    funcMode: 0,
    tomBase: tomAtual
  });
}

function abrirModalCifra(idMusica) {
  const m = (APP_STATE.repertorio || []).find(function(x) { return x['ID Música'] === idMusica; });
  if (!m) return;
  CIFRA_MODAL_ID = idMusica;
  CIFRA_MODAL_SEMITONS = 0;
  pararAutoScrollCifra();
  document.getElementById('cifraModalTitle').textContent = m['Título'] || 'Cifra';
  document.getElementById('cifraModalSub').textContent = [m['Artista'], m['Tom Prática'] || m['Tonalidade'], m['Capo']].filter(Boolean).join(' • ');
  document.getElementById('cifraModalTextarea').value = m['Cifra Texto'] || '';
  alternarEdicaoCifraModal(false);
  renderizarConteudoCifraModal();
  document.getElementById('cifraModal').classList.add('open');
}

function fecharModalCifra() {
  pararAutoScrollCifra();
  document.getElementById('cifraModal').classList.remove('open');
}

function transporCifraModal(delta) {
  CIFRA_MODAL_SEMITONS = Math.max(-6, Math.min(6, CIFRA_MODAL_SEMITONS + delta));
  renderizarConteudoCifraModal();
}

function pararAutoScrollCifra() {
  if (CIFRA_AUTOSCROLL_ID) {
    clearInterval(CIFRA_AUTOSCROLL_ID);
    CIFRA_AUTOSCROLL_ID = null;
  }
  const btn = document.getElementById('btnCifraAutoScroll');
  if (btn) btn.textContent = '▶ Rolagem';
}

function alternarAutoScrollCifra() {
  if (CIFRA_AUTOSCROLL_ID) {
    pararAutoScrollCifra();
    return;
  }
  const view = document.getElementById('cifraViewArea');
  const btn = document.getElementById('btnCifraAutoScroll');
  if (btn) btn.textContent = '⏸ Pausar';
  CIFRA_AUTOSCROLL_ID = setInterval(function() {
    if (!view) return;
    view.scrollTop += 1;
    if (view.scrollTop + view.clientHeight >= view.scrollHeight - 2) {
      pararAutoScrollCifra();
    }
  }, 55);
}

function alternarEdicaoCifraModal(forcar) {
  const edit = document.getElementById('cifraEditArea');
  const viewWrap = document.querySelector('#cifraModal .cifra-view-wrap');
  const abrir = forcar !== undefined ? forcar : (edit.style.display === 'none');
  if (abrir) pararAutoScrollCifra();
  edit.style.display = abrir ? 'block' : 'none';
  if (viewWrap) viewWrap.style.display = abrir ? 'none' : 'flex';
}

function salvarCifraDoModal() {
  const m = (APP_STATE.repertorio || []).find(function(x) { return x['ID Música'] === CIFRA_MODAL_ID; });
  if (!m) return;
  const texto = document.getElementById('cifraModalTextarea').value || '';
  const btn = document.getElementById('btnSalvarCifraModal');
  btn.disabled = true; btn.textContent = 'Salvando...';

  m['Cifra Texto'] = texto;
  salvarCacheLocal();
  alternarEdicaoCifraModal(false);
  renderizarConteudoCifraModal();
  if (TREINO_MUSICA_ID === CIFRA_MODAL_ID) renderizarConteudoTreino();
  renderizarRepertorio();
  if (STAGE_ATIVO) renderizarSlideEnsaio();

  chamarApi('salvarCifraMusica', { idMusica: CIFRA_MODAL_ID, cifraTexto: texto })
    .then(function() {
      btn.disabled = false; btn.textContent = 'Salvar cifra';
      mostrarToast('Cifra salva na nuvem', 'success');
    })
    .catch(function(e) {
      btn.disabled = false; btn.textContent = 'Salvar cifra';
      mostrarToast('Erro ao salvar cifra: ' + e.message, 'error');
    });
}

// ==================== IMPORTADOR NATIVO DE PLANILHA XLSX (ZERO DEPENDÊNCIAS) ====================
function excelSerialParaIso(val) {
  const s = String(val || '').trim();
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(s)) {
    const p = s.split('/');
    return p[2] + '-' + p[1] + '-' + p[0];
  }
  const num = Number(s);
  if (!isNaN(num) && num > 25000 && num < 65000) {
    const dt = new Date(Date.UTC(1899, 11, 30) + Math.floor(num) * 86400000);
    return dt.toISOString().slice(0, 10);
  }
  return s;
}

async function descompactarZipXlsx(arrayBuffer) {
  const view = new DataView(arrayBuffer);
  const bytes = new Uint8Array(arrayBuffer);
  const dec = new TextDecoder('utf-8');
  // Localiza End of Central Directory (0x06054b50)
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd === -1) throw new Error('Arquivo XLSX inválido.');

  const totalEntries = view.getUint16(eocd + 10, true);
  let cdOffset = view.getUint32(eocd + 16, true);
  const files = {};

  for (let e = 0; e < totalEntries; e++) {
    if (view.getUint32(cdOffset, true) !== 0x02014b50) break;
    const compMethod = view.getUint16(cdOffset + 10, true);
    const compSize = view.getUint32(cdOffset + 20, true);
    const nameLen = view.getUint16(cdOffset + 28, true);
    const extraLen = view.getUint16(cdOffset + 30, true);
    const commentLen = view.getUint16(cdOffset + 32, true);
    const localOffset = view.getUint32(cdOffset + 42, true);
    const name = dec.decode(bytes.subarray(cdOffset + 46, cdOffset + 46 + nameLen));
    cdOffset += 46 + nameLen + extraLen + commentLen;

    if (!name.endsWith('.xml') && !name.endsWith('.rels')) continue;
    const lhNameLen = view.getUint16(localOffset + 26, true);
    const lhExtraLen = view.getUint16(localOffset + 28, true);
    const dataStart = localOffset + 30 + lhNameLen + lhExtraLen;
    const rawSlice = bytes.subarray(dataStart, dataStart + compSize);

    if (compMethod === 0) {
      files[name] = dec.decode(rawSlice);
    } else if (compMethod === 8) {
      const ds = new DecompressionStream('deflate-raw');
      const writer = ds.writable.getWriter();
      writer.write(rawSlice);
      writer.close();
      const outBuf = await new Response(ds.readable).arrayBuffer();
      files[name] = dec.decode(outBuf);
    }
  }
  return files;
}

function extrairLinhasSheetXml(xmlText, sharedStrings) {
  const doc = new DOMParser().parseFromString(xmlText, 'application/xml');
  const rows = [];
  const rowEls = doc.getElementsByTagName('row');
  for (let r = 0; r < rowEls.length; r++) {
    const obj = {};
    const cells = rowEls[r].getElementsByTagName('c');
    for (let c = 0; c < cells.length; c++) {
      const cell = cells[c];
      const ref = (cell.getAttribute('r') || '').replace(/\d+/g, '');
      const t = cell.getAttribute('t');
      const vEl = cell.getElementsByTagName('v')[0];
      const isEl = cell.getElementsByTagName('is')[0];
      let val = '';
      if (vEl && vEl.textContent !== null) {
        val = (t === 's') ? (sharedStrings[Number(vEl.textContent)] || '') : vEl.textContent;
      } else if (isEl) {
        val = isEl.textContent || '';
      }
      obj[ref] = val;
    }
    rows.push(obj);
  }
  return rows;
}

async function importarPlanilhaXlsx(event) {
  const file = event && event.target && event.target.files ? event.target.files[0] : null;
  if (!file) return;
  const statusEl = document.getElementById('statusImportXlsx');
  const btn = document.getElementById('btnImportarXlsx');
  btn.disabled = true; btn.textContent = 'Lendo planilha...';
  statusEl.textContent = 'Extraindo abas de ' + file.name + '...';

  try {
    const buf = await file.arrayBuffer();
    const files = await descompactarZipXlsx(buf);
    const parser = new DOMParser();

    const sharedStrings = [];
    if (files['xl/sharedStrings.xml']) {
      const ssDoc = parser.parseFromString(files['xl/sharedStrings.xml'], 'application/xml');
      const sis = ssDoc.getElementsByTagName('si');
      for (let i = 0; i < sis.length; i++) sharedStrings.push(sis[i].textContent || '');
    }

    const wbDoc = parser.parseFromString(files['xl/workbook.xml'], 'application/xml');
    const relsDoc = parser.parseFromString(files['xl/_rels/workbook.xml.rels'], 'application/xml');
    const relMap = {};
    const rels = relsDoc.getElementsByTagName('Relationship');
    for (let i = 0; i < rels.length; i++) {
      relMap[rels[i].getAttribute('Id')] = 'xl/' + String(rels[i].getAttribute('Target') || '').replace(/^\//, '');
    }

    const sheetsByName = {};
    const shEls = wbDoc.getElementsByTagName('sheet');
    for (let i = 0; i < shEls.length; i++) {
      const nome = shEls[i].getAttribute('name');
      const rId = shEls[i].getAttribute('r:id') || shEls[i].getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
      const target = relMap[rId];
      if (nome && target && files[target]) {
        sheetsByName[nome] = extrairLinhasSheetXml(files[target], sharedStrings);
      }
    }

    const payload = { plano: [], instrumentos: [], diario: [], repertorio: [], desafios: [], timbres: [], biblioteca: [] };

    if (sheetsByName['Plano Semanal']) {
      sheetsByName['Plano Semanal'].slice(1).forEach(function(r) {
        if (r.A) payload.plano.push({ dia: r.A, principal: r.B, secundario: r.C, tipo: r.D, setup: r.E, foco1: r.F, foco2: r.G, foco3: r.H });
      });
    }
    if (sheetsByName['Instrumentos']) {
      sheetsByName['Instrumentos'].slice(1).forEach(function(r) {
        if (r.A) payload.instrumentos.push({ nome: r.A, ativo: r.B, equipamento: r.C, cor: r.D });
      });
    }
    if (sheetsByName['Diário de Prática']) {
      sheetsByName['Diário de Prática'].slice(1).forEach(function(r) {
        if (r.A || r.C) {
          payload.diario.push({
            idSessao: r.A, data: excelSerialParaIso(r.B), instrumento: r.C,
            minutos: Math.round(Number(r.D) || 0), tipoRegistro: r.E, sensacao: r.F,
            idAulaRef: r.G, musicaOuApp: r.H, bpm: r.I, anotacoes: r.J
          });
        }
      });
    }
    if (sheetsByName['Repertório Banda']) {
      sheetsByName['Repertório Banda'].slice(1).forEach(function(r) {
        if (r.B) {
          payload.repertorio.push({
            idMusica: r.A, titulo: r.B, artista: r.C, tonalidade: r.D,
            bpm: r.E ? String(Math.round(Number(r.E) || 0) || r.E) : '',
            statusGuitarra: r.F, statusViolao: r.G, statusPiano: r.H,
            statusBateria: r.I, statusVoz: r.J, linkCifraDrive: r.K,
            linkRef: r.L, notas: r.M, statusBaixo: r.N, estilo: r.O,
            listaRepertorio: r.P, bpmAtual: r.Q ? String(Math.round(Number(r.Q) || 0) || r.Q) : '',
            tomPratica: r.R, capo: r.S, linkCifraClub: r.T, linkSpotify: r.U, linkYtMusic: r.V
          });
        }
      });
    }
    if (sheetsByName['Desafio Mensal']) {
      sheetsByName['Desafio Mensal'].slice(1).forEach(function(r) {
        if (r.B) payload.desafios.push({ mesAno: excelSerialParaIso(r.A), titulo: r.B, descricao: r.C, instrumentos: r.D, status: r.E, idAudioFinal: r.F, aprendizados: r.G });
      });
    }
    if (sheetsByName['Caderno de Timbres']) {
      sheetsByName['Caderno de Timbres'].slice(1).forEach(function(r) {
        if (r.B) payload.timbres.push({ idTimbre: r.A, nome: r.B, instrumento: r.C, equipamento: r.D, patch: r.E, cadeia: r.F, ajustes: r.G, microfone: r.H, estilo: r.I, observacoes: r.J, favorito: r.K });
      });
    }
    if (sheetsByName['Biblioteca de Estudos']) {
      sheetsByName['Biblioteca de Estudos'].slice(1).forEach(function(r) {
        if (r.A && (String(r.L || '').toLowerCase() === 'sim' || String(r.N || '') === 'Gemini')) {
          payload.biblioteca.push({
            idAula: r.A, instrumento: r.B, nivel: r.C, ordem: r.D, categoria: r.E,
            titulo: r.F, resumo: r.G, conteudo: r.H, tipoSvg: r.I, dadosSvg: r.J,
            obrigatorio: r.K, concluido: r.L, dataConclusao: excelSerialParaIso(r.M),
            origem: r.N, linkDrive: r.O, bpm: r.P
          });
        }
      });
    }

    statusEl.textContent = 'Enviando ' + payload.repertorio.length + ' músicas, ' + payload.diario.length + ' práticas e demais abas para a nuvem...';
    const res = await chamarApi('importarBackupXlsx', payload);
    const r = res && res.resumo ? res.resumo : {};
    statusEl.textContent = '✓ Importação concluída: ' + (r.repertorio || 0) + ' músicas, ' + (r.diario || 0) + ' práticas, ' + (r.plano || 0) + ' dias do plano, ' + (r.desafios || 0) + ' desafios.';
    mostrarToast('Planilha importada com sucesso!', 'success');
    carregarDadosAplicativo();
  } catch (err) {
    statusEl.textContent = 'Erro ao importar: ' + (err && err.message ? err.message : String(err));
    mostrarToast('Erro ao importar planilha', 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = '📥 Selecionar arquivo .xlsx e importar';
    if (event && event.target) event.target.value = '';
  }
}
