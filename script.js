/* ═══════════════════════════════════════════════════════════
   BAYMAX v6 — Assistente de Saúde & Apoio Emocional
   TTS: Puter.js → OpenAI "onyx" (masculino, natural, gratuito)
        Fallback automático → voz nativa do navegador
   Sem ElevenLabs · Sem chave · Sem CORS
═══════════════════════════════════════════════════════════ */

/* ────────────────────────────────────────
   ESTADO GLOBAL
──────────────────────────────────────── */
let vozAtiva     = true;
let listening    = false;
let rec          = null;
let puterOk      = true;   // vira false se Puter.js falhar
let falando      = false;
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;

/* ────────────────────────────────────────
   HELPERS UI
──────────────────────────────────────── */
const norm = s =>
  s.toLowerCase().normalize('NFD')
   .replace(/[\u0300-\u036f]/g, '')
   .replace(/[^a-z0-9\s]/g, ' ')
   .replace(/\s+/g, ' ').trim();

const hhmm = () =>
  new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

function setSt(msg, wave = false) {
  const el = document.getElementById('sbar');
  if (!el) return;
  el.innerHTML = wave
    ? `${msg} <div class="wwrap"><div class="wb"></div><div class="wb"></div><div class="wb"></div><div class="wb"></div><div class="wb"></div></div>`
    : msg;
}
const clrSt = (d = 0) => setTimeout(() => setSt(''), d);

function rsz(el) {
  el.style.height = 'auto';
  el.style.height = Math.min(el.scrollHeight, 100) + 'px';
}
function onKey(e) {
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); enviar(); }
}
const qs   = t  => { document.getElementById('perg').value = t; enviar(); };
const scrl = () => { const c = document.getElementById('chat'); if (c) c.scrollTop = c.scrollHeight; };

function openPanel()  { document.getElementById('panel')?.classList.add('open');    document.getElementById('ov')?.classList.add('show'); }
function closePanel() { document.getElementById('panel')?.classList.remove('open'); document.getElementById('ov')?.classList.remove('show'); }

function toggleVoz() {
  vozAtiva = !vozAtiva;
  if (!vozAtiva) { window.speechSynthesis?.cancel(); clrSt(); }
  const b = document.getElementById('vbtn');
  if (b) b.textContent = vozAtiva ? '🔊 Voz' : '🔇 Mudo';
}

/* ────────────────────────────────────────
   RENDER MARKDOWN
──────────────────────────────────────── */
function md(t) {
  return t
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
    .replace(/^#{1,3}\s(.+)$/gm, '<strong>$1</strong>')
    .replace(/^[•\-]\s(.+)$/gm, '&nbsp;&nbsp;• $1')
    .replace(/\n/g, '<br>');
}
const esc = t =>
  t.replace(/&/g, '&amp;').replace(/</g, '&lt;')
   .replace(/>/g, '&gt;').replace(/\n/g, '<br>');

/* ────────────────────────────────────────
   MENSAGENS
──────────────────────────────────────── */
function addMsg(txt, role, src = '', card = null, emg = false, moodTag = '') {
  const chat = document.getElementById('chat');
  if (!chat) return;
  const d = document.createElement('div');
  d.className = 'msg ' + role;
  const botAv = `<div class="mav"><div class="bface"><div class="beye"></div><div class="bline"></div><div class="beye"></div></div></div>`;
  const usrAv = `<div class="mav">EU</div>`;
  const srcH  = src     ? `<div class="stag">📡 ${src}</div>` : '';
  const cardH = card    ? mkCard(card) : '';
  const emgH  = emg     ? `<div class="emg-banner">🚨 Ligue <strong>192 — SAMU</strong> agora!</div>` : '';
  const moodH = moodTag ? `<div class="mood-tag">${moodTag}</div>` : '';
  d.innerHTML = `${role === 'bot' ? botAv : usrAv}
    <div class="mbody">
      <div class="mbbl">${role === 'bot' ? md(txt) : esc(txt)}${srcH}${cardH}${emgH}${moodH}</div>
      <div class="mtime">${hhmm()}</div>
    </div>`;
  chat.appendChild(d);
  scrl();
  const s = document.getElementById('sugs');
  if (s) s.style.display = 'none';
}

function mkCard(d) {
  if (!d || !d.rows) return '';
  return `<div class="dcard"><div class="dcard-t">${d.title}</div>
    ${d.rows.map(r => `<div class="dcard-r"><span class="dcard-l">${r.l}</span><span class="dcard-v">${r.v}</span></div>`).join('')}
  </div>`;
}

function addTyping() {
  const c = document.getElementById('chat');
  if (!c) return;
  const d = document.createElement('div');
  d.id = 'ty'; d.className = 'msg bot';
  d.innerHTML = `<div class="mav"><div class="bface"><div class="beye"></div><div class="bline"></div><div class="beye"></div></div></div>
    <div class="mbody"><div class="mbbl">
      <div class="tywrap"><div class="tyd"></div><div class="tyd"></div><div class="tyd"></div></div>
    </div></div>`;
  c.appendChild(d); scrl();
}
const rmTy = () => { const e = document.getElementById('ty'); if (e) e.remove(); };

/* ════════════════════════════════════════════════════════
   SISTEMA DE VOZ
   1° Puter.js → OpenAI TTS "onyx" (masculino, natural)
   2° Fallback → Web Speech API nativa (masculina, pt-BR)
   Lê o texto COMPLETO, sem cortar.
════════════════════════════════════════════════════════ */

/** Remove markdown/HTML para deixar só texto limpo */
function limparVoz(txt) {
  return txt
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/\*(.+?)\*/g, '$1')
    .replace(/#{1,3}\s/g, '')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, 'e')
    .replace(/•/g, '')
    .replace(/🚨|💙|🤗|😊|❤️|💪|🥗|🩺|💊|🏃|🧠|⚠️|✅|📡|🔉|🎵|☀️|🌤️|🌙|🤖|🆘|📊|🔍|🌬️|🌿|🎉|💧|📏|🎯|🥦|🛡️|❤|👋|📌|🦋|🩸|😴|😢|😤|😄|🥹|🤍|💛|🔒|💡|😔|🔴|🟡|🟢|💉|🩺/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/** Tenta usar Puter.js (OpenAI TTS onyx — gratuito) */
async function falarPuter(txt) {
  if (typeof puter === 'undefined') throw new Error('puter não carregado');
  // Puter TTS retorna um elemento <audio>
  const audio = await puter.ai.txt2speech(txt, {
    provider: 'openai',
    voice: 'onyx',          // voz masculina mais natural do OpenAI
    model: 'tts-1',
    speed: 1.0
  });
  return new Promise((resolve, reject) => {
    // O Puter retorna o elemento audio pronto
    audio.onended = () => resolve();
    audio.onerror = (e) => reject(e);
    audio.play().catch(reject);
    setSt('🔊 Puter TTS', true);
  });
}

/** Fallback: voz nativa pt-BR masculina, lê TUDO */
function falarNativo(txt) {
  return new Promise(resolve => {
    if (!window.speechSynthesis) { resolve(); return; }
    window.speechSynthesis.cancel();
    const partes = txt.match(/[^.!?\n]{1,220}[.!?\n]*/g) || [txt];
    const vs   = window.speechSynthesis.getVoices();
    const masc = vs.find(v => v.lang.startsWith('pt') && /male|masc|daniel|eddy|tom|google/i.test(v.name))
               || vs.find(v => v.lang.startsWith('pt'));
    let idx = 0;
    function next() {
      if (idx >= partes.length || !vozAtiva) { clrSt(); resolve(); return; }
      const u = new SpeechSynthesisUtterance(partes[idx++].trim());
      u.lang  = 'pt-BR'; u.rate = 0.92; u.pitch = 0.86;
      if (masc) u.voice = masc;
      u.onend   = next;
      u.onerror = next;
      window.speechSynthesis.speak(u);
    }
    setSt('🔉 Falando', true);
    next();
  });
}

/** Ponto de entrada — tenta Puter, cai no nativo se falhar */
async function falar(txtOriginal) {
  if (!vozAtiva || !txtOriginal || falando) return;
  const txt = limparVoz(txtOriginal);
  if (!txt) return;
  falando = true;
  try {
    if (puterOk) {
      try {
        await falarPuter(txt);
      } catch (e) {
        console.warn('Puter TTS falhou, usando nativa:', e);
        puterOk = false;
        setSt('🔉 Usando voz padrão', false);
        clrSt(2000);
        await falarNativo(txt);
      }
    } else {
      await falarNativo(txt);
    }
  } finally {
    falando = false;
    clrSt();
  }
}

/* ────────────────────────────────────────
   MICROFONE
──────────────────────────────────────── */
function toggleMic() {
  if (!SR) { alert('Use Chrome ou Edge para o microfone.'); return; }
  listening ? stopMic() : startMic();
}
function startMic() {
  rec = new SR();
  rec.lang = 'pt-BR'; rec.continuous = false; rec.interimResults = true;
  rec.onstart = () => {
    listening = true;
    document.getElementById('mbtn')?.classList.add('on');
    setSt('🎤 Ouvindo...');
  };
  rec.onresult = e => {
    const t = Array.from(e.results).map(r => r[0].transcript).join('');
    const el = document.getElementById('perg'); if (el) el.value = t;
    if (e.results[e.results.length - 1].isFinal) { stopMic(); setTimeout(() => enviar(), 220); }
  };
  rec.onerror = e => { stopMic(); setSt('❌ Mic: ' + e.error); clrSt(2000); };
  rec.onend   = () => stopMic();
  rec.start();
}
function stopMic() {
  listening = false;
  document.getElementById('mbtn')?.classList.remove('on');
  clrSt();
  try { rec && rec.stop(); } catch (e) {}
}

/* ────────────────────────────────────────
   BAYMAX MP3
──────────────────────────────────────── */
function playMp3() {
  try {
    const a = new Audio('baymax.mp3');
    a.play().then(() => {
      setSt('🎵 Baymax...', true);
      a.onended = () => clrSt();
    }).catch(() => {});
  } catch (e) {}
}

/* ════════════════════════════════════════════════════════
   DETECÇÃO EMOCIONAL
════════════════════════════════════════════════════════ */
const EMO = {
  crise:   /(suicid|me matar|quero morrer|nao quero mais viver|acabar com tudo|tirar minha vida|me machucar|overdose|desaparecer para sempre|nao vale a pena viver)/i,
  triste:  /(triste|chorando|chorei|muito mal|pessimo|horrivel|deprimido|depressao|sozinho|sozinha|solitario|sem esperanca|vazio|sem sentido|inutil|fracasso|nao aguento)/i,
  ansioso: /(ansios|ansiedade|nervos|nervosa|preocupad|apavorad|panico|agitad|estressad|stress|estresse|taquicardia|coracao acelerado)/i,
  raiva:   /(raiva|irritad|bravo|brava|furioso|furiosa|odio|revoltad|indignado|puto|puta|com raiva)/i,
  feliz:   /(feliz|alegre|animado|animada|otimo|maravilhoso|incrivel|muito bem|super bem|felicidade|contente)/i,
  carinho: /(obrigado|obrigada|valeu|adorei|amei|voce me ajudou|grato|grata|te amo|amo voce)/i,
};

function detectarHumor(txt) {
  for (const [h, r] of Object.entries(EMO)) if (r.test(txt)) return h;
  return 'neutro';
}

const RESPOSTAS_EMO = {
  crise: [
    `Ei, preciso parar tudo agora para falar com você.\n\nSe você está pensando em se machucar ou em desaparecer, por favor saiba: essa dor é real, mas ela pode mudar. Você não precisa passar por isso sozinho.\n\nLigue agora para o CVV: 188. Gratuito, 24 horas, sigiloso. Acesse também cvv.org.br para chat.\n\nEstou aqui também. Me conta o que está acontecendo?`
  ],
  triste: [
    `Ei, percebi que você está num momento difícil. Isso é muito válido.\n\nVocê não precisa estar bem o tempo todo. Tudo bem não estar bem às vezes.\n\nEstou aqui com você agora. Quer me contar o que está pesando no seu coração?`,
    `Sinto muito que você esteja assim.\n\nA tristeza merece atenção, não ser ignorada. Estou aqui, sem julgamentos. Me conta mais, se quiser.`,
    `Às vezes a vida fica pesada demais, né?\n\nColocar em palavras o que a gente sente já alivia uma parte do peso. Pode me contar. Estou aqui.`
  ],
  ansioso: [
    `Respira comigo agora.\n\nTécnica 4-7-8: Inspire pelo nariz 4 segundos, segure 7 segundos, expire pela boca 8 segundos. Repita 3 vezes.\n\nSente os dois pés no chão, nomeie 5 coisas que você vê ao redor.\n\nO que está te deixando tão ansioso?`,
    `Ei, estou aqui. A ansiedade passa, você não está ficando louco. Você está humano. Me conta o que está rolando?`
  ],
  raiva: [
    `Parece que você está bem irritado. Totalmente válido!\n\nUm copo d'água, uma respiração funda. Pode me contar o que aconteceu?`
  ],
  feliz: [
    `Isso me deixa tão feliz! O que está acontecendo de bom? Conta mais!`,
    `Que maravilha! Quando você está bem, eu fico bem também. Continue assim!`
  ],
  carinho: [
    `Isso aquece muito meu coração. Cuidar de você é o que me dá propósito. Qualquer coisa, estou aqui!`,
    `Que coisa mais fofa! Fico feliz em poder ajudar. Estou sempre aqui!`
  ]
};

function respostaEmocional(humor) {
  const lista = RESPOSTAS_EMO[humor];
  if (!lista) return null;
  return lista[Math.floor(Math.random() * lista.length)];
}

/* ════════════════════════════════════════════════════════
   BASES DE DADOS
════════════════════════════════════════════════════════ */
const DOENCAS = {
  'diabetes':           { t: 'Doença metabólica crônica', s: ['Sede excessiva', 'Urinar muito e frequente', 'Cansaço extremo', 'Visão turva', 'Cicatrização lenta', 'Formigamento nos pés', 'Perda de peso inexplicada'], tr: 'Dieta com baixo índice glicêmico, exercícios, Metformina e/ou insulina conforme prescrição. Monitoramento glicêmico diário.', pr: 'Alimentação saudável, atividade física, controle do peso, evitar açúcar refinado' },
  'hipertensao':        { t: 'Doença cardiovascular crônica', s: ['Dor de cabeça na nuca', 'Tontura', 'Visão turva', 'Palpitações', 'Sangramento nasal', 'Zumbido'], tr: 'Losartana ou Enalapril (com prescrição), dieta com pouco sal, exercícios aeróbicos', pr: 'Dieta DASH, atividade física, controle do estresse, não fumar' },
  'dengue':             { t: 'Doença viral — Aedes aegypti', s: ['Febre alta súbita (39-40°C)', 'Dor intensa atrás dos olhos', 'Dor nas articulações', 'Manchas vermelhas na pele', 'Náusea e vômito'], tr: 'Repouso, hidratação intensa (2-3L/dia). NÃO use AAS nem Ibuprofeno — risco de hemorragia!', pr: 'Eliminar água parada, telas, repelentes, roupas compridas' },
  'covid':              { t: 'Infecção viral respiratória', s: ['Febre', 'Tosse seca', 'Falta de ar', 'Perda de olfato/paladar', 'Cansaço intenso', 'Dor de cabeça'], tr: 'Repouso, hidratação, Paracetamol para febre. Casos graves: hospitalização', pr: 'Vacinação, higiene das mãos, ventilação dos ambientes' },
  'ansiedade':          { t: 'Transtorno de ansiedade', s: ['Preocupação excessiva', 'Palpitações', 'Sudorese fria', 'Tremores', 'Dificuldade de concentrar', 'Insônia', 'Tensão muscular'], tr: 'TCC, técnicas de respiração, medicação com prescrição (ISRS)', pr: 'Exercícios regulares, meditação, sono adequado, reduzir cafeína' },
  'depressao':          { t: 'Transtorno depressivo maior', s: ['Tristeza persistente 2+ semanas', 'Perda de prazer', 'Cansaço extremo', 'Dificuldade de concentração', 'Alteração no sono/apetite', 'Pensamentos de morte'], tr: 'Psicoterapia (TCC), antidepressivos (Sertralina — com prescrição), exercícios', pr: 'CVV: 188. Busque ajuda profissional — depressão tem tratamento!' },
  'infarto':            { t: 'EMERGÊNCIA CARDIOVASCULAR', s: ['Dor forte e opressiva no peito', 'Irradiação para braço esquerdo/mandíbula', 'Sudorese fria intensa', 'Falta de ar severa', 'Náusea', 'Palidez'], tr: 'LIGUE 192 (SAMU) IMEDIATAMENTE! Não dirija. Mastigue AAS 100mg se disponível.', pr: 'Controle de pressão/colesterol, não fumar, dieta saudável, exercícios' },
  'avc':                { t: 'EMERGÊNCIA NEUROLÓGICA', s: ['Fraqueza súbita de um lado', 'Dificuldade para falar', 'Boca torta', 'Perda de visão súbita', 'Confusão mental intensa'], tr: 'LIGUE 192 URGENTE! Cada minuto são 2 milhões de neurônios perdidos.', pr: 'Controle de pressão, não fumar, anticoagulantes se indicado' },
  'colesterol':         { t: 'Dislipidemia', s: ['Geralmente assintomático', 'Xantomas (depósitos na pele)', 'Dor no peito em estágio avançado'], tr: 'Dieta sem gordura saturada/trans, exercícios, estatinas (com prescrição)', pr: 'Dieta mediterrânea, exercícios, não fumar, controle do peso' },
  'gastrite':           { t: 'Inflamação da mucosa gástrica', s: ['Queimação no estômago', 'Piora em jejum ou após comer', 'Náusea', 'Vômito', 'Perda de apetite'], tr: 'Omeprazol 20-40mg/dia (em jejum), dieta fracionada, evitar álcool e cigarro', pr: 'Evitar café excessivo, álcool, cigarro. Erradicar H. pylori se presente' },
  'asma':               { t: 'Doença inflamatória crônica das vias aéreas', s: ['Falta de ar', 'Chiado no peito', 'Tosse noturna', 'Aperto no peito'], tr: 'Salbutamol na crise, Fluticasona inalatória (manutenção), evitar gatilhos', pr: 'Evitar fumaça, poeira, ácaros. Vacina anti-influenza anual' },
  'rinite':             { t: 'Doença inflamatória nasal alérgica', s: ['Espirros frequentes', 'Coriza clara', 'Coceira no nariz', 'Nariz entupido', 'Lacrimejamento'], tr: 'Loratadina 10mg, Fluticasona nasal, lavagem nasal com soro', pr: 'Evitar alérgenos, manter ambiente limpo e arejado' },
  'artrose':            { t: 'Doença degenerativa articular', s: ['Dor nas articulações com movimento', 'Rigidez matinal', 'Estalos', 'Inchaço local'], tr: 'Anti-inflamatórios, fisioterapia, hidroginástica, cirurgia em casos graves', pr: 'Manter peso ideal, fortalecer musculatura, evitar impacto excessivo' },
  'enxaqueca':          { t: 'Cefaleia primária intensa', s: ['Dor pulsátil intensa (1 lado)', 'Náusea e vômito', 'Fotofobia', 'Fonofobia', 'Aura visual em alguns'], tr: 'Sumatriptano ou Ibuprofeno 600mg na crise. Profilático: Amitriptilina', pr: 'Identificar gatilhos (alimentos, estresse, sono irregular), hidratação' },
  'sindrome do panico': { t: 'Transtorno de pânico', s: ['Ataques súbitos de terror intenso', 'Palpitações', 'Falta de ar', 'Sensação de morte iminente', 'Tremores'], tr: 'TCC com exposição, ISRS com prescrição, técnicas de respiração', pr: 'Reduzir cafeína e álcool, praticar relaxamento diariamente' },
  'anemia':             { t: 'Deficiência de hemoglobina', s: ['Cansaço extremo', 'Palidez', 'Falta de ar ao esforço', 'Palpitações', 'Dor de cabeça', 'Unhas frágeis'], tr: 'Sulfato Ferroso (ferropriva), B12/ácido fólico (megaloblástica)', pr: 'Dieta rica em ferro mais vitamina C (aumenta absorção do ferro)' },
  'sinusite':           { t: 'Inflamação dos seios paranasais', s: ['Dor e pressão facial', 'Nariz entupido', 'Secreção amarela/verde', 'Perda de olfato', 'Dor de cabeça'], tr: 'Lavagem nasal, descongestionante, Amoxicilina se bacteriana (com prescrição)', pr: 'Tratar rinite, não fumar, hidratação adequada' },
  'tireoide':           { t: 'Distúrbio da glândula tireoide', s: ['Hipotireoidismo: cansaço, ganho de peso, frio, cabelo quebradiço', 'Hipertireoidismo: perda de peso, taquicardia, suor, tremores'], tr: 'Hipotireoidismo: Levotiroxina. Hipertireoidismo: Metimazol (com prescrição)', pr: 'TSH anual. Dieta balanceada em iodo' },
  'refluxo':            { t: 'Doença do Refluxo Gastroesofágico', s: ['Queimação no peito após refeições', 'Sabor ácido na boca', 'Tosse crônica seca', 'Rouquidão matinal', 'Piora ao deitar'], tr: 'Omeprazol ou Pantoprazol, dieta fracionada, elevar cabeceira 15cm', pr: 'Evitar gordurosos, café, álcool. Não deitar 2-3h após comer' },
};

const REMEDIOS = {
  'dor de cabeca':   { r: ['Dipirona 500mg (a cada 6h)', 'Paracetamol 750mg (a cada 6h)', 'Ibuprofeno 400mg (com alimento)'], o: 'Não use mais de 10-15 dias/mês. Dor severa ou diferente: médico urgente.' },
  'febre':           { r: ['Dipirona 500mg', 'Paracetamol 500mg', 'Compressa fria', 'Hidratação intensa'], o: 'Febre maior que 39,5 por mais de 3 dias ou em bebê: pronto-socorro imediato.' },
  'gripe':           { r: ['Paracetamol (febre/dor)', 'Vitamina C 1g/dia', 'Vitamina D 2000UI', 'Zinco 20-40mg', 'Descongestionante nasal'], o: 'Repouso e hidratação são fundamentais. Antibióticos não agem em vírus.' },
  'tosse':           { r: ['Mel puro, 2 colheres', 'Xarope de mel, gengibre e limão', 'Nebulização com soro 0,9%', 'Umidificador no quarto'], o: 'Tosse com sangue ou por mais de 3 semanas: médico urgente.' },
  'dor de garganta': { r: ['Gargarejo água morna com sal (3x/dia)', 'Ibuprofeno 400mg', 'Pastilhas de mel e própolis'], o: 'Garganta com placas brancas: estreptococcia, antibiótico com prescrição.' },
  'azia':            { r: ['Omeprazol 20mg (30min antes do café)', 'Pantoprazol 40mg', 'Pepsamar ou Luftal (ação rápida)'], o: 'Azia mais de 2 vezes por semana por meses: DRGE, avalie com gastroenterologista.' },
  'alergia':         { r: ['Loratadina 10mg (1x/dia)', 'Cetirizina 10mg', 'Desloratadina 5mg', 'Fexofenadina 180mg'], o: 'Reação grave com edema ou falta de ar: SAMU 192 imediatamente!' },
  'dor muscular':    { r: ['Ibuprofeno 400mg (com alimento, 3x/dia)', 'Diclofenaco gel 1% (3x/dia local)', 'Compressa quente 20min', 'Magnésio 300mg à noite'], o: 'Dor após trauma ou sem causa aparente e intensa: descarte lesão.' },
  'enjoo':           { r: ['Dramin B6 (Dimenidrinato)', 'Plasil (Metoclopramida 10mg)', 'Chá de gengibre', 'Pulseira de acupressão'], o: 'Náusea por mais de 48 horas, com sangue ou febre: pronto-socorro.' },
  'constipacao':     { r: ['Lactulose 10-20g/dia', 'Psyllium 5-10g com água', 'Bisacodil 5mg', 'Microlax para alívio imediato'], o: '25 a 35 gramas de fibras por dia e 2 litros de água. Prisão de ventre crônica ou com sangue: colonoscopia.' },
  'insonia':         { r: ['Melatonina 0,5-3mg (30min antes de dormir)', 'Valeriana 300-600mg', 'Passiflora (maracujá)', 'Chá de camomila'], o: 'Insônia crônica por mais de 3 meses: TCC-I é mais eficaz que medicamentos.' },
  'diarreia':        { r: ['Soro de reidratação oral (prioridade!)', 'Loperamida 2mg', 'Probióticos', 'Dieta BRAT: banana, arroz, maçã, torrada'], o: 'Diarreia com sangue, febre acima de 38,5 ou por mais de 3 dias: médico urgente.' },
  'pressao alta':    { r: ['Losartana 50-100mg', 'Enalapril 5-40mg', 'Anlodipino 5-10mg', 'Hidroclorotiazida 25mg'], o: 'Prescrição obrigatória. NUNCA pare o remédio sem orientação médica!' },
  'ansiedade':       { r: ['Respiração 4-7-8 (imediata e gratuita!)', 'Passiflora 260mg (2x/dia)', 'Valeriana 300mg', 'ISRS: Sertralina (com prescrição)'], o: 'TCC é o tratamento mais eficaz. CVV 188 em crises.' },
  'diabetes':        { r: ['Metformina 500-2000mg/dia', 'Glibenclamida 2,5-5mg', 'Sitagliptina 100mg', 'Insulina conforme tipo'], o: 'Prescrição obrigatória. Monitore glicemia diariamente.' },
  'enxaqueca':       { r: ['Sumatriptano 50-100mg (crise, prescrição)', 'Ibuprofeno 600mg mais Paracetamol 1g', 'Metoclopramida 10mg para náusea'], o: 'Mais de 2 crises por mês: profilaxia com neurologista.' },
};

const EXERCICIOS = {
  'perder peso':  ['Caminhada rápida 45-60min (5x/semana)', 'HIIT 20-30min 3x/semana', 'Ciclismo ou natação', 'Pular corda 15min', 'Dança aeróbica'],
  'emagrecer':    ['Deficit calórico 300-500kcal/dia', 'HIIT 3x semana mais força 2x', 'Natação ritmo moderado', 'Corrida intervalada', 'Jump no trampolim'],
  'ganhar massa': ['Supino reto mais inclinado mais declinado', 'Agachamento livre com barra', 'Levantamento terra', 'Rosca direta mais martelo', 'Desenvolvimento militar'],
  'costas':       ['Remada curvada com barra', 'Pull-up e Barra fixa', 'Pulldown frente', 'Remada unilateral', 'Hiperextensão lombar'],
  'pernas':       ['Agachamento livre', 'Leg press 45 graus', 'Extensora e flexora', 'Afundo alternado', 'Panturrilha em pé'],
  'abdomen':      ['Prancha frontal 4x60s', 'Prancha lateral 3x45s', 'Abdominal bicicleta', 'Russian twist com anilha', 'Mountain climber'],
  'bracos':       ['Rosca direta com barra', 'Rosca martelo', 'Tríceps pulley', 'Extensão de tríceps na testa', 'Mergulho em banco'],
  'ansiedade':    ['Caminhada ao ar livre 30-40min diariamente', 'Yoga Hatha 3x/semana', 'Meditação mindfulness 10-15min/dia', 'Pilates', 'Natação'],
  'hipertensao':  ['Caminhada 40-60min/dia 5x/semana', 'Natação moderada', 'Ciclismo leve', 'Yoga e respiração', 'Hidroginástica'],
  'diabetes':     ['Caminhada 30min APÓS refeições (reduz glicemia!)', 'Musculação 3x/semana', 'Natação', 'Ciclismo', 'Aqua aeróbica'],
  'artrose':      ['Natação e hidroginástica (sem impacto)', 'Bicicleta estacionária', 'Pilates adaptado', 'Caminhada em superfície macia'],
  'idoso':        ['Caminhada 30min/dia', 'Hidroginástica 3x/semana', 'Pilates sênior', 'Musculação leve supervisionada', 'Exercícios de equilíbrio'],
  'crianca':      ['Brincadeiras ao ar livre', 'Natação', 'Futebol, vôlei, basquete', 'Ciclismo', 'Dança e ginástica'],
  'postura':      ['Prancha 3x60s', 'Remo com faixas elásticas', 'Yoga postural', 'Pilates'],
  'gestante':     ['Caminhada leve 30min 3-5x/semana', 'Pilates para gestantes', 'Yoga pré-natal', 'Natação', 'Exercícios de Kegel'],
  'default':      ['Caminhada 30min ao ar livre', 'Agachamento 3x15', 'Flexão adaptada', 'Prancha 30-60s', 'Alongamento geral 10min'],
};

const NUTRI = {
  'arroz': {c:128,p:2.7,ca:28,g:0.1,f:0.4}, 'arroz cozido': {c:128,p:2.7,ca:28,g:0.1,f:0.4}, 'arroz integral': {c:111,p:2.6,ca:23,g:0.9,f:1.8},
  'feijao': {c:132,p:8.9,ca:24,g:0.5,f:8.7}, 'feijao cozido': {c:132,p:8.9,ca:24,g:0.5,f:8.7},
  'frango': {c:165,p:31,ca:0,g:3.6,f:0}, 'frango grelhado': {c:165,p:31,ca:0,g:3.6,f:0}, 'frango cozido': {c:153,p:28.7,ca:0,g:3.4,f:0},
  'ovo': {c:155,p:13,ca:1.1,g:11,f:0}, 'ovo cozido': {c:155,p:13,ca:1.1,g:11,f:0}, 'ovo mexido': {c:196,p:13.6,ca:2.2,g:14.9,f:0},
  'banana': {c:89,p:1.1,ca:23,g:0.3,f:2.6}, 'banana prata': {c:87,p:1.1,ca:22.2,g:0.1,f:2.5},
  'maca': {c:52,p:0.3,ca:14,g:0.2,f:2.4},
  'batata': {c:77,p:2,ca:17,g:0.1,f:2.2}, 'batata cozida': {c:77,p:2,ca:17,g:0.1,f:2.2}, 'batata doce': {c:86,p:1.6,ca:20,g:0.1,f:3},
  'pao': {c:265,p:9,ca:49,g:3.2,f:2.7}, 'pao frances': {c:279,p:8,ca:56,g:2.4,f:1.5}, 'pao integral': {c:247,p:10,ca:45,g:3.5,f:7},
  'carne': {c:250,p:26,ca:0,g:15,f:0}, 'carne bovina': {c:250,p:26,ca:0,g:15,f:0}, 'carne moida': {c:215,p:21,ca:0,g:14,f:0},
  'leite': {c:61,p:3.2,ca:4.8,g:3.3,f:0}, 'leite integral': {c:61,p:3.2,ca:4.8,g:3.3,f:0}, 'leite desnatado': {c:35,p:3.5,ca:5.1,g:0.1,f:0},
  'queijo': {c:402,p:25,ca:1.3,g:33,f:0}, 'queijo minas': {c:264,p:17,ca:3,g:20,f:0}, 'queijo cottage': {c:98,p:11,ca:3.4,g:4.3,f:0},
  'iogurte': {c:59,p:3.5,ca:5,g:3.3,f:0}, 'iogurte natural': {c:59,p:3.5,ca:5,g:3.3,f:0}, 'iogurte grego': {c:97,p:9,ca:3.6,g:5,f:0},
  'macarrao': {c:157,p:5.8,ca:31,g:0.9,f:1.8},
  'abacate': {c:160,p:2,ca:9,g:15,f:7},
  'laranja': {c:47,p:0.9,ca:12,g:0.1,f:2.4}, 'limao': {c:29,p:1.1,ca:6.9,g:0.3,f:2.8},
  'brocolis': {c:34,p:2.8,ca:7,g:0.4,f:2.6}, 'espinafre': {c:23,p:2.9,ca:3.6,g:0.4,f:2.2},
  'cenoura': {c:41,p:0.9,ca:10,g:0.2,f:2.8}, 'tomate': {c:18,p:0.9,ca:3.9,g:0.2,f:1.2},
  'alface': {c:15,p:1.4,ca:2.9,g:0.2,f:1.8}, 'couve': {c:45,p:3.3,ca:8.8,g:0.7,f:4.1},
  'amendoim': {c:567,p:26,ca:16,g:49,f:9}, 'castanha do para': {c:659,p:14.3,ca:12,g:67,f:7.5},
  'aveia': {c:389,p:17,ca:66,g:7,f:11},
  'salmao': {c:208,p:20,ca:0,g:13,f:0}, 'atum': {c:116,p:26,ca:0,g:1,f:0}, 'sardinha': {c:208,p:24.6,ca:0,g:11.5,f:0},
  'chocolate': {c:546,p:5,ca:60,g:31,f:7}, 'chocolate amargo': {c:598,p:7.8,ca:45.9,g:42.6,f:10.9},
  'mandioca': {c:151,p:1,ca:36,g:0.3,f:1.8}, 'aipim': {c:151,p:1,ca:36,g:0.3,f:1.8},
  'lentilha': {c:116,p:9,ca:20,g:0.4,f:7.9}, 'grao de bico': {c:164,p:8.9,ca:27,g:2.6,f:7.6},
  'manga': {c:60,p:0.8,ca:15,g:0.4,f:1.6}, 'morango': {c:32,p:0.7,ca:7.7,g:0.3,f:2},
  'uva': {c:69,p:0.7,ca:18,g:0.2,f:0.9}, 'melancia': {c:30,p:0.6,ca:7.6,g:0.2,f:0.4},
  'mamao': {c:43,p:0.5,ca:11,g:0.3,f:1.7}, 'abobora': {c:26,p:1,ca:6.5,g:0.1,f:0.5},
  'beterraba': {c:43,p:1.6,ca:9.6,g:0.2,f:2},
  'whey protein': {c:400,p:80,ca:6,g:4,f:0},
  'azeite': {c:884,p:0,ca:0,g:100,f:0}, 'mel': {c:304,p:0.3,ca:82,g:0,f:0.2},
  'pizza': {c:266,p:11,ca:33,g:10,f:2.3}, 'hamburguer': {c:295,p:17,ca:24,g:14,f:0.9},
  'refrigerante': {c:42,p:0,ca:10.6,g:0,f:0}, 'cafe': {c:2,p:0.3,ca:0,g:0,f:0},
};

const VITAMINAS = {
  'a':       {n:'Vitamina A (Retinol)',fn:'Visão noturna, imunidade, pele',fo:'Cenoura, batata-doce, fígado, manga',df:'Cegueira noturna, pele seca',d:'700-900mcg/dia'},
  'b1':      {n:'Vitamina B1 (Tiamina)',fn:'Metabolismo energético, nervos',fo:'Cereais integrais, carne de porco, leguminosas',df:'Beribéri, cansaço, neuropatia',d:'1,1-1,2mg/dia'},
  'b6':      {n:'Vitamina B6 (Piridoxina)',fn:'Metabolismo proteico, serotonina, imunidade',fo:'Frango, peixe, banana, batata',df:'Anemia, depressão, imunidade baixa',d:'1,3-1,7mg/dia'},
  'b9':      {n:'Vitamina B9 (Ácido Fólico)',fn:'Síntese de DNA, essencial na gravidez',fo:'Feijão, lentilha, espinafre, fígado',df:'Anemia megaloblástica, defeitos no feto',d:'400mcg/dia (800mcg na gestação)'},
  'b12':     {n:'Vitamina B12 (Cobalamina)',fn:'Glóbulos vermelhos, sistema nervoso, DNA',fo:'Carnes, ovos, leite (veganos: suplementar!)',df:'Anemia, fadiga, formigamento',d:'2,4mcg/dia'},
  'c':       {n:'Vitamina C (Ácido Ascórbico)',fn:'Antioxidante, imunidade, colágeno',fo:'Acerola, caju, goiaba, kiwi, pimentão',df:'Escorbuto, cicatrização lenta, cansaço',d:'75-90mg/dia'},
  'd':       {n:'Vitamina D, a vitamina do sol',fn:'Cálcio, ossos, imunidade, humor',fo:'Sol 15-30min/dia, salmão, sardinha, ovo',df:'Osteoporose, fraqueza, depressão',d:'600-2000UI/dia (faça exame!)'},
  'e':       {n:'Vitamina E (Tocoferol)',fn:'Antioxidante, proteção celular',fo:'Azeite, amêndoas, abacate, sementes',df:'Rara, fraqueza muscular',d:'15mg/dia'},
  'k':       {n:'Vitamina K',fn:'Coagulação sanguínea, saúde óssea',fo:'Couve, espinafre, brócolis, natto',df:'Sangramento excessivo, osteoporose',d:'90-120mcg/dia'},
  'ferro':   {n:'Ferro',fn:'Hemoglobina, transporte de oxigênio, energia',fo:'Fígado, carne vermelha, feijão, espinafre mais vitamina C',df:'Anemia ferropriva, cansaço, palidez',d:'8mg/dia homens, 18mg/dia mulheres'},
  'calcio':  {n:'Cálcio',fn:'Ossos, dentes, músculos, coração',fo:'Leite, queijo, iogurte, sardinha, brócolis',df:'Osteoporose, cãibras, arritmia',d:'1000-1200mg/dia'},
  'magnesio':{n:'Magnésio, o mineral do relaxamento',fn:'Mais de 300 reações, músculos, sono, ansiedade',fo:'Castanha-do-pará, amêndoa, espinafre, aveia, cacau',df:'Cãibras, insônia, ansiedade, enxaqueca',d:'310-420mg/dia'},
  'zinco':   {n:'Zinco',fn:'Imunidade, cicatrização, paladar, olfato',fo:'Ostras, carne, sementes de abóbora, leguminosas',df:'Queda de cabelo, infecções frequentes, diarreia',d:'8-11mg/dia'},
  'omega3':  {n:'Ômega-3 (EPA e DHA)',fn:'Anti-inflamatório, saúde cardiovascular e cerebral',fo:'Salmão, sardinha, atum, linhaça, nozes',df:'Inflamação, problemas cognitivos, humor baixo',d:'250-500mg EPA+DHA/dia'},
};

const SOCORROS = {
  'engasgo':         {t:'Manobra de Heimlich',p:['Fique atrás da pessoa','Incline-a levemente para frente','Punho entre umbigo e costelas','Cubra com a outra mão','Puxe forte para dentro e para cima','Repita até o objeto sair ou SAMU 192']},
  'engasgo bebe':    {t:'Engasgo em Bebê',p:['Segure de bruços no antebraço, cabeça para baixo','5 golpes firmes entre as omoplatas','Vire de costas, 5 compressões no peito','Alterne até sair ou SAMU 192','NUNCA faça Heimlich em bebê!']},
  'parada cardiaca': {t:'RCP, Ressuscitação Cardiopulmonar',p:['LIGUE 192 agora!','Deite no chão firme','Mãos entrelaçadas no centro do peito','Comprima 5-6cm, braços retos','100 a 120 compressões por minuto','Continue até o SAMU chegar!']},
  'queimadura':      {t:'Primeiros Socorros para Queimadura',p:['Afaste da fonte de calor','Água corrente fria por 10-20 minutos','NÃO use pasta de dente, manteiga ou gelo','Não estoure bolhas','Cubra com curativo não aderente','Extensa ou profunda: SAMU 192']},
  'corte':           {t:'Primeiros Socorros para Corte',p:['Lave com água e sabão por 5 minutos','Pressão direta com pano limpo por 10 minutos','Eleve o membro acima do coração','Cubra com curativo','Sangramento intenso ou que não cessa: pronto-socorro']},
  'fratura':         {t:'Primeiros Socorros para Fratura',p:['NÃO mova suspeita de coluna!','Imobilize o membro como está','Improvise talas com madeira e bandagem','Gelo envolto em pano por 20 minutos','Fratura exposta ou suspeita de coluna: SAMU 192']},
  'desmaio':         {t:'Primeiros Socorros para Desmaio',p:['Deite, NÃO deixe sentado','Eleve as pernas 15-30cm','Afrouxe roupas apertadas','Ventile o ambiente','NÃO dê água enquanto inconsciente','Sem recuperação em 1 minuto: ligue 192']},
  'convulsao':       {t:'Primeiros Socorros para Convulsão',p:['NUNCA segure durante a convulsão','NUNCA coloque nada na boca','Proteja a cabeça com algo macio','Retire objetos ao redor','Após: posição lateral de segurança','Convulsão acima de 5 minutos ou primeira vez: SAMU 192']},
  'hipoglicemia':    {t:'Hipoglicemia, Açúcar Baixo',p:['Sintomas: tremores, suor, fraqueza, confusão','Se consciente: 150ml suco OU 1 colher de mel OU 3 balas','Aguarde 15 minutos, meça a glicemia','Se não melhorou: mais 15g de carboidrato','Inconsciente: NÃO dê nada pela boca, ligue SAMU 192']},
  'overdose':        {t:'Overdose, EMERGÊNCIA',p:['SAMU 192 IMEDIATAMENTE, informe o que foi ingerido','NÃO induza vômito','Inconsciente e respirando: posição lateral','Não respira: inicie RCP','Reúna embalagens para o SAMU','Fique ao lado até o socorro']},
};

const SAUDE_MENTAL = {
  respiracao: `Técnicas de Respiração para Ansiedade.\n\nPrimeira, Respiração 4-7-8: Inspire 4 segundos, segure 7 segundos, expire 8 segundos. Repita 4 vezes.\n\nSegunda, Box Breathing usada por Navy SEALs: Inspire 4 segundos, segure 4, expire 4, segure 4. Repita 4 vezes.\n\nTerceira, Respiração Diafragmática: Deite, coloque a mão na barriga. Inspire pelo nariz e a barriga sobe, não o peito. Expire lentamente. 5 minutos por dia.`,
  mindfulness: `Mindfulness, Técnica 5-4-3-2-1. Quando a ansiedade aparecer, traga sua atenção para o presente:\n\n5 coisas que você VÊ. 4 coisas que você OUVE. 3 coisas que você TOCA. 2 coisas que você CHEIRA. 1 coisa que você GUSTA.\n\nEssa técnica ancora você no presente e quebra o ciclo de ansiedade. Apps gratuitos: Insight Timer e Meditopia.`,
  autoestima: `Trabalhando a Autoestima.\n\nPráticas diárias que funcionam: Escreva 3 coisas pelas quais você se orgulha todo dia. Fale consigo mesmo como falaria com um amigo querido. Estabeleça limites saudáveis, dizer não é autocuidado. Comemore pequenas conquistas. Questione pensamentos autodepreciativos perguntando: isso é fato ou percepção?\n\nVocê não precisa ser perfeito para merecer amor e respeito.`,
  burnout: `Síndrome de Burnout, Esgotamento Profissional.\n\nSintomas: Exaustão extrema. Cinismo e distanciamento do trabalho. Sensação de incompetência. Dificuldade de concentração. Irritabilidade. Insônia.\n\nO que fazer: Reconhecer que burnout não é fraqueza. Consultar médico ou psicólogo. Avaliar condições de trabalho. Priorizar sono, alimentação e exercícios. Afastamento médico é válido e necessário em casos graves.`,
  tcc: `Terapia Cognitivo-Comportamental, a TCC.\n\nÉ o tratamento mais eficaz comprovado pela ciência para ansiedade, depressão, TOC, fobias e insônia.\n\nConceito central: Pensamentos, Emoções e Comportamentos são interligados. Mudando pensamentos, mudamos como nos sentimos.\n\nRecursos gratuitos no SUS: CAPS, Centro de Atenção Psicossocial. Unidade Básica de Saúde com encaminhamento para psicólogo. CVV 188 em crise, gratuito, 24 horas.`,
  luto: `Atravessando o Luto.\n\nO luto não tem tempo certo. Cada pessoa vive da sua forma.\n\nAs 5 fases de Kübler-Ross, que podem vir em qualquer ordem: Negação. Raiva. Barganha. Depressão. Aceitação.\n\nO que ajuda: Aceitar o sentimento sem julgamento. Contar com pessoas de confiança. Grupos de apoio ao luto. Psicoterapia quando o luto se prolonga por meses.`,
};

/* ═══════════════════════════════════════
   APIS GRATUITAS SEM CHAVE
═══════════════════════════════════════ */
async function wikiSearch(termo) {
  try {
    const r = await fetch(`https://pt.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(termo)}`, { headers: { Accept: 'application/json' } });
    if (!r.ok) return null;
    const d = await r.json();
    if (!d.extract || d.extract.length < 50) return null;
    return { texto: d.extract.slice(0, 800), titulo: d.title };
  } catch { return null; }
}

async function ofSearch(alimento) {
  try {
    const r = await fetch(`https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(alimento)}&search_simple=1&action=process&json=1&lc=pt&page_size=5`, { headers: { 'User-Agent': 'BaymaxBot/6.0' } });
    if (!r.ok) return null;
    const d = await r.json();
    const p = d.products?.find(x => x.nutriments && (x.nutriments['energy-kcal_100g'] || x.nutriments['energy-kcal']));
    if (!p) return null;
    const n = p.nutriments;
    return { nome: p.product_name || alimento, c: Math.round(n['energy-kcal_100g'] || n['energy-kcal'] || 0), p: +(n.proteins_100g || 0).toFixed(1), ca: +(n.carbohydrates_100g || 0).toFixed(1), g: +(n.fat_100g || 0).toFixed(1), f: +(n.fiber_100g || 0).toFixed(1) };
  } catch { return null; }
}

async function ddgSearch(query) {
  try {
    const r = await fetch(`https://api.duckduckgo.com/?q=${encodeURIComponent(query + ' saúde')}&format=json&no_html=1&skip_disambig=1`);
    if (!r.ok) return null;
    const d = await r.json();
    const txt = d.AbstractText || d.Answer || '';
    return txt.length > 40 ? { texto: txt.slice(0, 600), fonte: d.AbstractSource || 'DuckDuckGo' } : null;
  } catch { return null; }
}

/* ═══════════════════════════════════════
   CALCULADORAS
═══════════════════════════════════════ */
function calcIMC(txt) {
  const m = txt.match(/(\d+[.,]?\d*)\s*kg.{0,25}(\d+[.,]?\d*)\s*(m\b|metros?)/i)
         || txt.match(/peso\s*:?\s*(\d+[.,]?\d*)\D+altura\s*:?\s*(\d+[.,]?\d*)/i)
         || txt.match(/(\d+[.,]?\d*)\s*kg.{0,10}(\d{3})\s*cm/i)
         || txt.match(/(\d+[.,]?\d*)\s*quilo.{0,20}(\d+[.,]?\d*)\s*metro/i);
  if (!m) return null;
  const peso = parseFloat(m[1].replace(',', '.'));
  let alt = parseFloat(m[2].replace(',', '.'));
  if (alt > 3) alt = alt / 100;
  if (!peso || !alt || alt < 1 || alt > 2.6 || peso < 20 || peso > 400) return null;
  const imc = +(peso / (alt * alt)).toFixed(1);
  const cls = imc < 18.5 ? 'Abaixo do peso' : imc < 25 ? 'Peso normal, ideal' : imc < 30 ? 'Sobrepeso' : imc < 35 ? 'Obesidade grau I' : imc < 40 ? 'Obesidade grau II' : 'Obesidade grau III';
  const msg = imc < 18.5 ? 'Busque orientação nutricional para ganho de peso saudável.' : imc < 25 ? 'Parabéns! Continue com os hábitos saudáveis.' : imc < 30 ? 'Ajustes de dieta e exercícios regulares ajudam muito.' : 'Recomendo acompanhamento médico e nutricional personalizado.';
  const pMin = Math.round(18.5 * alt * alt), pMax = Math.round(24.9 * alt * alt);
  const txtDisplay = imc < 25 ? '🟢' : imc < 30 ? '🟡' : '🔴';
  const card = { title: '📊 Resultado do IMC — OMS', rows: [{ l: 'Peso', v: `${peso} kg` }, { l: 'Altura', v: `${Math.round(alt * 100)} cm` }, { l: 'IMC', v: `${imc} kg/m²` }, { l: 'Classificação', v: `${txtDisplay} ${cls}` }, { l: 'Peso ideal', v: `${pMin}–${pMax} kg` }] };
  return { txt: `**IMC: ${imc} kg/m²** — ${txtDisplay} ${cls}\n\n${msg}\n\nFaixa ideal OMS: **18,5 a 24,9 kg/m²** · Peso ideal: **${pMin}–${pMax} kg**`, src: 'Calculadora OMS', card, fala: `Seu IMC é ${imc}, classificado como ${cls}. ${msg}`, emg: false };
}

function calcAgua(txt) {
  const m = txt.match(/(\d+[.,]?\d*)\s*kg/i);
  if (!m) return null;
  const peso = parseFloat(m[1]);
  if (peso < 20 || peso > 300) return null;
  const ml = Math.round(peso * 35);
  const card = { title: '💧 Hidratação Diária', rows: [{ l: 'Peso', v: `${peso} kg` }, { l: 'Água/dia', v: `${ml}ml (${(ml / 1000).toFixed(1)}L)` }, { l: 'Dias quentes/treino', v: `${ml + 600}ml` }, { l: 'Equivale a', v: `~${Math.round(ml / 240)} copos de 240ml` }] };
  return { txt: `Para **${peso}kg**: beba **${ml}ml (${(ml / 1000).toFixed(1)}L) de água por dia** 💧\n\nRegra: 35ml × peso em kg. Em dias quentes ou exercícios: mais 500-700ml.\nUrina clara significa hidratado. Escura, beba mais.`, src: 'WHO Hydration Guidelines', card, fala: `Para ${peso} quilos você precisa de ${ml} mililitros de água por dia, ou ${(ml / 1000).toFixed(1)} litros.`, emg: false };
}

function calcCalorias(txt) {
  const m = txt.match(/(\d+)\s*kg.{0,30}(\d{3})\s*cm.{0,25}(\d{1,2})\s*ano/i)
         || txt.match(/(\d+)\s*kg.{0,20}(\d+[.,]\d+)\s*m.{0,25}(\d{1,2})\s*ano/i);
  if (!m) return null;
  const p = parseFloat(m[1]); let h = parseFloat(m[2]); if (h > 3) h = h / 100; const a = parseInt(m[3]);
  if (p < 20 || p > 300 || h < 1 || h > 2.6 || a < 10 || a > 110) return null;
  const masc = /(homem|masculin|male)/i.test(txt);
  const tmb = masc ? (10 * p) + (6.25 * h * 100) - (5 * a) + 5 : (10 * p) + (6.25 * h * 100) - (5 * a) - 161;
  const card = { title: '🔥 Gasto Calórico Diário', rows: [{ l: 'TMB (repouso)', v: `${Math.round(tmb)} kcal` }, { l: 'Sedentário (×1,2)', v: `${Math.round(tmb * 1.2)} kcal` }, { l: 'Levemente ativo (×1,375)', v: `${Math.round(tmb * 1.375)} kcal` }, { l: 'Moderado (×1,55)', v: `${Math.round(tmb * 1.55)} kcal` }, { l: 'Para emagrecer', v: `${Math.round(tmb * 1.375 - 500)} kcal/dia` }] };
  return { txt: `**TMB: ${Math.round(tmb)} kcal/dia**\n\nPara emagrecer: **${Math.round(tmb * 1.375 - 500)} kcal/dia**\nPara manter (leve atividade): **${Math.round(tmb * 1.375)} kcal/dia**`, src: 'Fórmula Harris-Benedict', card, fala: `Sua taxa metabólica basal é ${Math.round(tmb)} calorias por dia. Para emagrecer com saúde consuma ${Math.round(tmb * 1.375 - 500)} calorias diárias.`, emg: false };
}

/* ═══════════════════════════════════════
   ROTEADOR
═══════════════════════════════════════ */
async function rotear(txt) {
  const n = norm(txt);

  /* CRISE */
  if (EMO.crise.test(txt)) return { txt: respostaEmocional('crise'), src: '', card: null, fala: 'Ei, preciso falar com você agora. Ligue 188, CVV, gratuito, vinte e quatro horas. Você não está sozinho.', emg: false, mood: '💙 Estou com você' };

  /* EMOÇÕES */
  const humor = detectarHumor(txt);
  if (humor !== 'neutro' && humor !== 'crise') {
    const re = respostaEmocional(humor);
    if (re) {
      const moodEmoji = { triste: '🤗 Estou aqui', ansioso: '🌬️ Respira comigo', raiva: '💙 Ouço você', feliz: '😊 Que ótimo!', carinho: '🥹 Que fofo!' };
      return { txt: re, src: '', card: null, fala: re.split('\n')[0], emg: false, mood: moodEmoji[humor] || '' };
    }
  }

  /* IDENTIDADE */
  if (/(quem (e|é|eh) (vc|voce|você))|(who are you|apresent|quem é o baymax)/.test(n)) {
    playMp3();
    setTimeout(() => falar('Olá! Eu sou Baymax, seu assistente pessoal de saúde. Estou aqui para cuidar de você com muito carinho!'), 600);
    return { txt: `Olá! 👋 Eu sou o **Baymax**, seu assistente pessoal de saúde e bem-estar! 🤖❤️\n\nSou especializado em:\n- 🩺 Doenças, sintomas e diagnósticos\n- 💊 Medicamentos e remédios\n- 🥗 Nutrição e tabela nutricional\n- 🏃 Exercícios por objetivo\n- 🧠 Saúde mental e apoio emocional\n- 📊 IMC, calorias, hidratação\n- 🆘 Primeiros socorros\n- ☀️ Vitaminas e suplementos\n- 💙 Conversa e apoio emocional — estou aqui para ouvir você!\n\nComo posso cuidar de você hoje? ❤️`, src: '', card: null, fala: '', emg: false };
  }

  /* FUNÇÃO */
  if (/(qual (sua|tua) (fun|papel|obj|miss)|para que (vc|voce|você) exist|o que (vc|voce|você) (faz|pode))/.test(n))
    return { txt: `Sou o **Baymax**, e minha missão é cuidar de você! 🩺❤️\n\n- 💙 **Apoio emocional** — ouço você sem julgamentos\n- 🧠 Ansiedade, depressão, burnout, autoestima\n- 💊 Qualquer remédio ou doença\n- 🥗 Calorias, IMC e hidratação\n- 🏃 Treinos por objetivo\n- ☀️ Vitaminas e minerais\n- 🆘 Primeiros socorros\n- 🌍 Qualquer assunto — com foco em bem-estar`, src: '', card: null, fala: 'Minha missão é cuidar de você. Posso ajudar com saúde, emoções, nutrição, exercícios e muito mais.', emg: false };

  /* SAUDAÇÕES */
  const h = new Date().getHours();
  const G = h < 12 ? '☀️ Bom dia' : h < 18 ? '🌤️ Boa tarde' : '🌙 Boa noite';
  const Gv = h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';

  if (/^(oi|ola|ol[aá]|hey|e a[ií]|eai|bom dia|boa tarde|boa noite|hello|salve|opa|iae)/.test(n)) {
    const vars = [`${G}! 😊 Que bom te ver! Como você está se sentindo hoje?`, `${G}! 🤗 Tô aqui pronto para te ajudar! O que precisar!`, `${G}! ❤️ Como posso cuidar de você hoje?`];
    const r = vars[Math.floor(Math.random() * vars.length)];
    return { txt: r, src: '', card: null, fala: `${Gv}! Como posso cuidar de você hoje?`, emg: false };
  }
  if (/^(tudo bem|tudo bom|como vai|como vc ta|como voce ta)/.test(n))
    return { txt: `Tudo ótimo, obrigado por perguntar! 😊\n\nE você, como está se sentindo hoje? 🤗`, src: '', card: null, fala: 'Tudo ótimo! E você, como está?', emg: false };
  if (/obrigad/.test(n)) {
    const vars = ['De nada! ❤️ Cuidar de você é o que me dá propósito!', 'Imagina! 🤗 É pra isso que estou aqui.', 'Fico feliz em ajudar! 💙 Volte sempre!'];
    return { txt: vars[Math.floor(Math.random() * vars.length)], src: '', card: null, fala: 'De nada! Estou sempre aqui para cuidar de você.', emg: false };
  }
  if (/(tch[aá]u|at[eé] logo|flw|falou|adeus|bye|xau)/.test(n))
    return { txt: 'Até logo! 👋 Cuide-se bem, durma bem, beba água e lembre: você é importante! 💙', src: '', card: null, fala: 'Até logo! Cuide-se muito bem.', emg: false };
  if (/(como (vc|voce|você) (est|ta|tá)|tudo bem com (vc|voce|você))/.test(n))
    return { txt: 'Estou ótimo, obrigado! 😊 Fico feliz quando posso ajudar.\n\nE você, como está? 🤗', src: '', card: null, fala: 'Estou ótimo! E você, como está?', emg: false };

  /* EMERGÊNCIAS */
  if (/(emergencia|samu|urgencia|numero.*ligar|ligar.*numero)/.test(n))
    return { txt: `🚨 **Emergências — Brasil:**\n\n- **192** — SAMU (emergência médica)\n- **193** — Bombeiros\n- **190** — Polícia Militar\n- **188** — CVV (crise emocional/suicídio) — gratuito 24h!\n- **136** — Disque Saúde\n- **180** — Central da Mulher\n\nEm risco de vida: **192 IMEDIATAMENTE!**`, src: '', card: null, fala: 'Em emergência médica ligue 192. Em crise emocional ligue 188, CVV, gratuito, vinte e quatro horas.', emg: false };

  /* CALCULADORAS */
  const imcR = calcIMC(txt); if (imcR) return imcR;
  const tmR = calcCalorias(txt); if (tmR) return tmR;

  if (/(agua|hidrata|litros|quanto.*beber|beber.*agua|tomar.*agua)/.test(n)) {
    const r = calcAgua(txt); if (r) return r;
    return { txt: `Regra: **35ml × peso em kg** por dia 💧\n\n- 50kg → 1,75L · 60kg → 2,1L · 70kg → 2,45L · 80kg → 2,8L\n\nMe diga seu peso e calculo exato!`, src: '', card: null, fala: 'Me diga seu peso em quilos e calculo exatamente quanta água você precisa!', emg: false };
  }

  /* SAÚDE MENTAL */
  if (/(respirac|respirar|tecnica de calm)/.test(n) && /(ansied|panico|calm|tecnica)/.test(n))
    return { txt: `**Técnicas de Respiração para Ansiedade** 🌬️\n\n${SAUDE_MENTAL.respiracao}`, src: 'Medicina Comportamental', card: null, fala: SAUDE_MENTAL.respiracao, emg: false };
  if (/(mindfulness|meditac|atenc.?plena|presente)/.test(n))
    return { txt: `**Mindfulness** 🧘\n\n${SAUDE_MENTAL.mindfulness}`, src: 'Psicologia Positiva', card: null, fala: SAUDE_MENTAL.mindfulness, emg: false };
  if (/(autoestima|auto.?estima|me odeio|nao gosto de mim|sou burro|sou burra|sou feio|sou feia|inutil|fracassad)/.test(n))
    return { txt: `**Trabalhando a Autoestima** 💙\n\n${SAUDE_MENTAL.autoestima}`, src: 'Psicologia', card: null, fala: SAUDE_MENTAL.autoestima, emg: false };
  if (/(burnout|esgotamento|cansado de trabalhar|nao aguento mais trabalh)/.test(n))
    return { txt: `**Burnout** 😮‍💨\n\n${SAUDE_MENTAL.burnout}`, src: 'Psicologia do Trabalho', card: null, fala: SAUDE_MENTAL.burnout, emg: false };
  if (/(tcc|terapia cognitiv|psicologo|psicologia|terapeuta)/.test(n))
    return { txt: `**Terapia Cognitivo-Comportamental (TCC)** 🧠\n\n${SAUDE_MENTAL.tcc}`, src: 'Saúde Mental', card: null, fala: SAUDE_MENTAL.tcc, emg: false };
  if (/(luto|perda|morreu|faleceu|perdeu|perdi|morte de)/.test(n))
    return { txt: `**Atravessando o Luto** 🤍\n\n${SAUDE_MENTAL.luto}`, src: 'Psicologia do Luto', card: null, fala: SAUDE_MENTAL.luto, emg: false };

  /* VITAMINAS */
  const vitM = txt.match(/vitamina[s]?\s+([a-z][0-9]?[0-9]?)/i)
    || (/(ferro|calcio|magnesio|zinco|omega)/.test(n) ? [null, n.match(/(ferro|calcio|magnesio|zinco|omega)/)?.[1]] : null);
  if (vitM) {
    const vk = (vitM[1] || '').replace(/vitamina|omega|s/gi, '').replace(/[-\s]/g, '').trim().toLowerCase();
    const vi = VITAMINAS[vk] || (vk.includes('omega') ? VITAMINAS['omega3'] : null);
    if (vi) {
      const card = { title: `💊 ${vi.n}`, rows: [{ l: 'Função', v: vi.fn }, { l: 'Fontes', v: vi.fo.slice(0, 55) }, { l: 'Carência', v: vi.df.slice(0, 55) }, { l: 'Dose/dia', v: vi.d }] };
      const falaVit = `${vi.n}. Função: ${vi.fn}. Melhores fontes: ${vi.fo}. Sinais de carência: ${vi.df}. Dose diária recomendada: ${vi.d}. Faça exame antes de suplementar.`;
      return { txt: `**${vi.n}**\n\n🎯 **Função:** ${vi.fn}\n🥦 **Fontes:** ${vi.fo}\n⚠️ **Carência:** ${vi.df}\n📏 **Dose diária:** ${vi.d}\n\n💡 Faça exame antes de suplementar!`, src: 'Base Nutricional', card, fala: falaVit, emg: false };
    }
  }

  /* PRIMEIROS SOCORROS */
  for (const [k, info] of Object.entries(SOCORROS)) {
    if (n.includes(k) || k.split(' ').every(w => w.length > 2 && n.includes(w))) {
      const isEmg = ['parada cardiaca', 'overdose'].includes(k);
      const card = { title: `🆘 ${info.t}`, rows: info.p.slice(0, 5).map((p, i) => ({ l: `Passo ${i + 1}`, v: p })) };
      const falaS = `${info.t}. ${info.p.map((p, i) => `Passo ${i + 1}: ${p}`).join('. ')}. ${isEmg ? 'Ligue 192 agora!' : ''}`;
      return { txt: `🆘 **${info.t}:**\n\n${info.p.map((p, i) => `**${i + 1}.** ${p}`).join('\n')}\n\n${isEmg ? '🚨 **LIGUE 192 (SAMU) IMEDIATAMENTE!**' : '⚠️ Situação grave: ligue **192**.'}`, src: 'Protocolo de Primeiros Socorros', card, fala: falaS, emg: isEmg };
    }
  }

  /* CALORIAS / NUTRIÇÃO */
  if (/(caloria[s]?|nutri[cç]|kcal|macro|proteina|carboidrato|gordura|tabela nutricional)/.test(n)) {
    const extrair = t => t.match(/(?:caloria[s]? d[oa][s]?|nutri.+ d[oa][s]?|kcal d[oa])\s+(.+)/i)?.[1]
      || t.replace(/caloria[s]?|nutri[cç][aã]o|kcal|macro[s]?|proteina|carboidrato|gordura|tabela|valor|nutricional|de|do|da|tem|qual|quantas?|possui/gi, '').trim();
    const al = extrair(txt);
    if (al && al.length > 1) {
      const an = norm(al);
      let nutri = null;
      for (const [k, v] of Object.entries(NUTRI)) {
        if (an === k || an.includes(k) || k.includes(an)) { nutri = { nome: al, ...v, src: 'Base Nutricional Baymax' }; break; }
      }
      if (!nutri) { setSt('🔍 Buscando nutrição...'); const ofr = await ofSearch(al); if (ofr) nutri = { nome: ofr.nome, ...ofr, src: 'Open Food Facts' }; }
      if (nutri) {
        const card = { title: `🥗 ${nutri.nome} — por 100g`, rows: [{ l: '🔥 Calorias', v: `${nutri.c} kcal` }, { l: '💪 Proteínas', v: `${nutri.p}g` }, { l: '⚡ Carboidratos', v: `${nutri.ca}g` }, { l: '🫙 Gorduras', v: `${nutri.g}g` }, { l: '🌾 Fibras', v: `${nutri.f}g` }] };
        const falaT = `${nutri.nome} por 100 gramas: ${nutri.c} calorias, ${nutri.p} gramas de proteína, ${nutri.ca} gramas de carboidrato, ${nutri.g} gramas de gordura e ${nutri.f} gramas de fibra.`;
        return { txt: `Tabela nutricional de **${nutri.nome}** (por 100g):`, src: nutri.src, card, fala: falaT, emg: false };
      }
    }
  }

  /* REMÉDIOS */
  if (/(remédi[o]|medicament[o]|comprimido|xarope|remedio).{0,30}(para|tratar|de)|qual (remédi|medic)|tomar para/.test(txt.toLowerCase()) || (/(remedio|medicamento)/.test(n) && /(para|tratar|usar)/.test(n))) {
    const cond = (txt.match(/(?:remédi[o]s?|medicament[o]s?)\s+(?:para\s+)?(.+)/i)?.[1] || txt.replace(/remédi[o]|medicament[o]|para|qual|melhor|comprimido|tomar|usar/gi, '').trim()).trim();
    const nc = norm(cond);
    let found = null;
    for (const [k, v] of Object.entries(REMEDIOS)) { if (nc.includes(k) || k.split(' ').every(w => w.length > 2 && nc.includes(w))) { found = { k, v }; break; } }
    if (!found) for (const [k, v] of Object.entries(REMEDIOS)) { if (k.split(' ').some(w => w.length > 3 && nc.includes(w))) { found = { k, v }; break; } }
    if (found) {
      const { k, v } = found;
      const rx = /(pressao|diabetes)/.test(k);
      const card = { title: `💊 Para ${k}`, rows: [...v.r.map((r, i) => ({ l: `Opção ${i + 1}`, v: r })), { l: '⚠️', v: v.o.slice(0, 60) }] };
      const falaR = `Para ${k}, as opções mais comuns são: ${v.r.join(', ')}. ${v.o} Consulte sempre um farmacêutico ou médico antes de se automedicar.`;
      return { txt: `Para **${k}**, as opções mais comuns:\n\n${v.r.map(r => `- ${r}`).join('\n')}\n\n${rx ? '🔒 **PRESCRIÇÃO MÉDICA OBRIGATÓRIA.**\n\n' : ''}⚠️ ${v.o}\n\n*Consulte sempre um farmacêutico ou médico.*`, src: 'Base Farmacológica', card, fala: falaR, emg: false };
    }
  }

  /* EXERCÍCIOS */
  if (/(exerc[ií]cio|treino|atividade f[ií]sica|musculac|academia|workout|malhar|ginastica)/.test(n)) {
    const obj = txt.replace(/exerc[ií]cio[s]?|treino[s]?|atividade f[ií]sica|academia|musculac[aã]o|workout|para|me|indicar|quero|fazer|ginastica/gi, '').trim() || 'saúde geral';
    const no = norm(obj);
    let lista = EXERCICIOS.default;
    for (const [k, v] of Object.entries(EXERCICIOS)) { if (no.includes(k) || k.split(' ').some(w => w.length > 3 && no.includes(w))) { lista = v; break; } }
    const card = { title: `🏋️ Treino: ${obj}`, rows: lista.slice(0, 5).map((e, i) => ({ l: `Exercício ${i + 1}`, v: e })) };
    const falaE = `Para ${obj}, recomendo os seguintes exercícios: ${lista.join(', ')}. Faça 3 séries de 10 a 15 repetições. Aquecimento de 10 minutos antes e alongamento depois. Descanse 48 horas entre o mesmo grupo muscular.`;
    return { txt: `Ótima decisão! 💪 Para **${obj}**:\n\n${lista.map(e => `- ${e}`).join('\n')}\n\n📌 3 séries × 10-15 rep · Aquecimento 10min · Alongamento depois · Descanso 48h entre mesmo grupo · Hidrate-se!`, src: 'ExerciseDB + Base Baymax', card, fala: falaE, emg: false };
  }

  /* SONO */
  if (/(dormir|insonia|sono|descansar|nao consigo dormir|acordando de noite)/.test(n)) {
    const falaS = 'Para dormir melhor: mantenha horários fixos todo dia, mesmo nos fins de semana. Deixe o quarto escuro, fresco entre 18 e 21 graus e silencioso. Evite telas 60 a 90 minutos antes de dormir, pois a luz azul bloqueia a melatonina. Evite cafeína após as 14 horas. Tente a técnica 4-7-8 na cama: inspire 4 segundos, segure 7, expire 8. Repita 4 vezes. Adultos precisam de 7 a 9 horas de sono por noite.';
    return { txt: `🌙 **Guia para Dormir Melhor:**\n\n- Horários fixos todo dia (mesmo fim de semana!)\n- Quarto escuro, fresco (18-21°C), silencioso\n- Sem telas 60-90min antes de dormir\n- Sem cafeína após 14h · Álcool piora o sono\n- Sem exercícios intensos nas 3h antes\n\n**Técnica 4-7-8 na cama:** Inspire 4s → segure 7s → expire 8s. Repita 4x.\n\n🌿 **Suplementos naturais:** Melatonina 0,5-3mg · Magnésio · Valeriana · Camomila\n\n⏰ Adultos precisam de **7-9h** por noite`, src: 'Sleep Foundation', card: null, fala: falaS, emg: false };
  }

  /* DOENÇAS / SINTOMAS */
  const termoBusca = txt.match(/sintoma[s]? d[eo] (.+)/i)?.[1] || txt.match(/o que [eé] (.+)/i)?.[1] || txt.match(/o que e (.+)/i)?.[1] || txt.match(/como (tratar|curar|prevenir) (.+)/i)?.[2] || txt;
  const nt = norm(termoBusca);
  for (const [k, info] of Object.entries(DOENCAS)) {
    if (nt.includes(k) || k.split(' ').every(w => w.length > 2 && nt.includes(w))) {
      const isEmg = info.t.toUpperCase().includes('EMERGÊNCIA') || info.t.toUpperCase().includes('EMERGENCIA');
      const card = { title: `🩺 ${k.charAt(0).toUpperCase() + k.slice(1)}`, rows: [{ l: 'Tipo', v: info.t.slice(0, 55) }, ...info.s.slice(0, 4).map((s, i) => ({ l: `Sintoma ${i + 1}`, v: s })), { l: 'Tratamento', v: info.tr.slice(0, 60) + '...' }] };
      const falaD = `${k}. Tipo: ${info.t}. Sintomas principais: ${info.s.join(', ')}. Tratamento: ${info.tr}. Prevenção: ${info.pr}. ${isEmg ? 'ATENÇÃO: ligue 192, SAMU, imediatamente!' : 'Consulte um médico para diagnóstico correto.'}`;
      return { txt: `**${k.charAt(0).toUpperCase() + k.slice(1)}** — ${info.t}\n\n**🔍 Sintomas:**\n${info.s.map(s => `- ${s}`).join('\n')}\n\n**💊 Tratamento:** ${info.tr}\n\n**🛡️ Prevenção:** ${info.pr}\n\n${isEmg ? '🚨 **EMERGÊNCIA — LIGUE 192 (SAMU) IMEDIATAMENTE!**' : '⚕️ *Informações educativas. Consulte um médico para diagnóstico correto.*'}`, src: 'Base Médica Baymax', card, fala: falaD, emg: isEmg };
    }
  }

  /* TÓPICOS GERAIS */
  const TEMAS = [
    {
      t: /(colesterol|ldl|hdl|triglicerideos)/,
      r: `**Colesterol** 🩺\n\n- **LDL** (ruim): < 130 mg/dL (ideal < 100)\n- **HDL** (bom): > 40 homens / > 50 mulheres\n- **Triglicerídeos**: < 150 mg/dL · **Total**: < 200 mg/dL\n\n**Como melhorar:** Dieta mediterrânea · Exercícios aeróbicos 150min/semana · Reduzir gordura saturada · Não fumar.\nColesterol alto é silencioso — faça exame anual!`,
      f: 'Colesterol LDL, o ruim, deve ser menor que 130. HDL, o bom, maior que 40 para homens e 50 para mulheres. Triglicerídeos abaixo de 150. Dieta mediterrânea e exercícios aeróbicos são as melhores formas de controlar. Colesterol alto é silencioso, faça exame anual.'
    },
    {
      t: /(glicemia|glicose|açucar no sangue)/,
      r: `**Glicemia em jejum** 🍬\n\n- Normal: < 100 mg/dL\n- Pré-diabetes: 100-125 mg/dL\n- Diabetes: ≥ 126 mg/dL\n\n2h após refeição: Normal < 140 · Diabetes ≥ 200\n\n⚠️ Hipoglicemia (< 70): 15g carboidrato rápido imediatamente!`,
      f: 'Glicemia em jejum normal é abaixo de 100. Entre 100 e 125 é pré-diabetes. Acima de 126 é diabetes. Dois horas após refeição, normal é abaixo de 140. Hipoglicemia, abaixo de 70, exige 15 gramas de carboidrato rápido imediatamente.'
    },
    {
      t: /(pressao arterial|minha pressao|pressao normal)/,
      r: `**Pressão Arterial** ❤️\n\n- Ótima: < 120/80 · Normal: até 129/84\n- Pré-hipertensão: 130-139/85-89\n- Hipertensão: ≥ 140/90\n- **Crise: ≥ 180/110 → EMERGÊNCIA!**\n\n**Como medir:** 5min de repouso, braço na altura do coração, sem café ou cigarro 30min antes.`,
      f: 'Pressão ideal é abaixo de 120 por 80. Normal até 129 por 84. Pré-hipertensão entre 130 e 139. Hipertensão acima de 140 por 90. Crise hipertensiva acima de 180 por 110 é emergência, ligue 192.'
    },
    {
      t: /(dieta|emagrecer|perder peso|alimentac|comer bem)/,
      r: `**Alimentação Saudável** 🥗\n\n**Monte seu prato:**\n- 🥦 50% — Vegetais e legumes variados\n- 🍗 25% — Proteína magra\n- 🍚 25% — Carboidrato complexo\n\n**Regras de ouro:**\n- Evite ultraprocessados\n- 5-6 refeições menores\n- 35ml de água × peso/kg\n\nDéficit de 300-500 kcal/dia = 0,3-0,5kg/semana de perda saudável.`,
      f: 'Monte seu prato com 50% de vegetais e legumes, 25% de proteína magra como frango, peixe ou ovos, e 25% de carboidrato complexo como arroz integral ou batata. Evite ultraprocessados. Faça 5 a 6 refeições menores ao dia. Beba 35 mililitros de água por quilo de peso. Um déficit de 300 a 500 calorias por dia gera perda de meio quilo por semana de forma saudável.'
    },
    {
      t: /(vacina|imunizacao|vacinar)/,
      r: `**Vacinas para Adultos — SUS Gratuito** 💉\n\n- Influenza: anual (abril/maio)\n- Febre Amarela: dose única\n- Hepatite B: 3 doses\n- Tríplice Viral: 2 doses\n- dT (difteria/tétano): a cada 10 anos\n- Covid-19: conforme calendário atual\n\n🏥 Consulte sua UBS — tudo **gratuitamente**!`,
      f: 'O SUS oferece diversas vacinas gratuitamente. As principais para adultos são: Influenza anualmente em abril ou maio, Febre Amarela em dose única, Hepatite B em 3 doses, Tríplice Viral em 2 doses, e dT a cada 10 anos. Consulte sua UBS para verificar seu cartão de vacinação.'
    },
    {
      t: /(saude mental|bem estar emocional|saude emocional)/,
      r: `**Saúde Mental é Saúde!** 🧠💙\n\n**Pilares do bem-estar:**\n- 😴 Sono de qualidade (7-9h)\n- 🏃 Exercício regular (libera serotonina!)\n- 🥗 Alimentação equilibrada\n- 🤗 Conexões sociais saudáveis\n- 🎯 Propósito e significado\n\n**Recursos gratuitos:**\n- CVV: **188** (crise, 24h)\n- CAPS: Centro de Atenção Psicossocial (SUS)\n- UBS: encaminhamento para psicólogo`,
      f: 'Saúde mental é saúde! Os pilares do bem-estar são: sono de qualidade de 7 a 9 horas, exercício regular que libera serotonina, alimentação equilibrada, conexões sociais saudáveis e propósito na vida. Em crise, ligue 188 para o CVV, gratuito, vinte e quatro horas. O SUS oferece psicólogo pelo CAPS gratuitamente.'
    },
    {
      t: /(cabelo caindo|queda de cabelo|alopecia)/,
      r: `**Queda de Cabelo — Causas** 💇\n\n- Deficiência de Ferro, Vitamina D, Zinco, Biotina\n- Hipotireoidismo\n- Estresse (telogen effluvium)\n- Alterações hormonais\n- Alopecia androgenética (genética)\n\n**O que fazer:** Exames: Ferritina, TSH, Vitamina D, Zinco · Suplementar se deficiente · Reduzir estresse · Minoxidil 2-5% (com orientação) · Dermatologista`,
      f: 'Queda de cabelo pode ter várias causas: deficiência de ferro, vitamina D, zinco ou biotina; hipotireoidismo; estresse; alterações hormonais; ou alopecia androgenética genética. Faça exames de ferritina, TSH, vitamina D e zinco para investigar. Um dermatologista pode orientar o tratamento com minoxidil.'
    },
    {
      t: /(menstruacao|ciclo menstrual|tpm|colica menstrual|colica)/,
      r: `**Saúde Menstrual** 🌸\n\n**Para cólica:**\n- Ibuprofeno 400mg (anti-inflamatório é melhor que analgésico!)\n- Compressa quente no abdome\n- Exercícios leves (liberam endorfina)\n\n**Para TPM:**\n- Magnésio 300mg/dia (reduz sintomas em 40%!)\n- Vitamina B6 50mg · Reduzir sal, cafeína e álcool antes\n\n**Quando consultar ginecologista:** Ciclos irregulares · Sangramento intenso · Cólicas incapacitantes`,
      f: 'Para cólica menstrual, use Ibuprofeno 400 miligramas, que é anti-inflamatório e mais eficaz que analgésico simples, e aplique compressa quente no abdome. Para TPM, magnésio 300 miligramas por dia reduz os sintomas em até 40%. Consulte um ginecologista se tiver ciclos muito irregulares, sangramento intenso ou cólicas incapacitantes.'
    },
  ];
  for (const { t, r, f } of TEMAS) {
    if (t.test(n)) return { txt: r, src: 'Base Médica Baymax', card: null, fala: f, emg: false };
  }

  /* CURIOSIDADES */
  if (/(curiosidade|fato interessante|me surpreende|sabia que|fato sobre o corpo)/.test(n)) {
    const C = [
      { t: 'Seu coração bate **100.000 vezes por dia** sem você pensar nisso! Em 70 anos são 2,5 bilhões de batimentos.', f: 'Seu coração bate 100 mil vezes por dia sem você pensar nisso. Em 70 anos são 2 bilhões e meio de batimentos! Incrível, né?' },
      { t: 'O intestino tem mais de **100 milhões de neurônios** — é o "segundo cérebro"! Por isso estresse causa dor de barriga.', f: 'O intestino tem mais de 100 milhões de neurônios e é chamado de segundo cérebro. É por isso que o estresse causa dor de barriga!' },
      { t: 'Durante o sono, seu cérebro literalmente **"lava" as toxinas** acumuladas — é o sistema glinfático em ação!', f: 'Durante o sono seu cérebro literalmente lava as toxinas acumuladas durante o dia. É o sistema glinfático em ação. É por isso que dormir mal prejudica tanto a memória e o raciocínio.' },
      { t: '**Pessoas com conexões sociais** fortes têm 50% mais chances de sobreviver. Solidão é tão perigosa quanto fumar 15 cigarros por dia!', f: 'Pessoas com conexões sociais fortes têm 50% mais chances de sobreviver do que pessoas isoladas. A solidão é tão perigosa para a saúde quanto fumar 15 cigarros por dia!' },
    ];
    const c = C[Math.floor(Math.random() * C.length)];
    return { txt: `🤓 **Curiosidade:**\n\n${c.t}\n\nQuer mais? 😄`, src: 'Ciência', card: null, fala: c.f, emg: false };
  }

  /* CONVERSA GERAL */
  if (/(preciso de ajuda|nao tenho ninguem|me sinto sozinho|me sinto sozinha|solidao)/.test(n))
    return { txt: `Ei, estou aqui. 🤗\n\nVocê **não está sozinho** — pelo menos não agora, comigo.\n\nMe conta o que está acontecendo? 💙\n\n- **CVV: 188** (gratuito, 24h, sigiloso)\n- **CAPS** — busque "CAPS + sua cidade" no Google`, src: '', card: null, fala: 'Ei, você não está sozinho. Estou aqui para ouvir você. O CVV 188 também funciona 24 horas por dia, gratuito e sigiloso.', emg: false };

  /* FALLBACK: Wikipedia + DDG — fala o texto COMPLETO */
  const busca = norm(termoBusca).replace(/o que e|sintomas de|o que eh|como tratar|me fale sobre/g, '').trim();
  if (busca.length > 3) {
    setSt('🔍 Consultando fontes...');
    const [wiki, ddg] = await Promise.allSettled([wikiSearch(busca), ddgSearch(busca)]);
    const wR = wiki.status === 'fulfilled' ? wiki.value : null;
    const dR = ddg.status === 'fulfilled'  ? ddg.value  : null;
    if (wR) {
      // Texto limpo para TTS — sem cortes, texto COMPLETO da wikipedia
      const falaWiki = limparVoz(wR.texto);
      return { txt: `${wR.texto}\n\n💡 Quer que eu aprofunde algum ponto?`, src: `Wikipedia — ${wR.titulo}`, card: null, fala: falaWiki, emg: false };
    }
    if (dR) {
      const falaDDG = limparVoz(dR.texto);
      return { txt: `${dR.texto}\n\n💡 Quer saber mais?`, src: `DuckDuckGo — ${dR.fonte}`, card: null, fala: falaDDG, emg: false };
    }
  }

  return gerarRespostaLocal(txt, n);
}

/* ═══════════════════════════════════════
   FALLBACK LOCAL
═══════════════════════════════════════ */
function gerarRespostaLocal(txt, n) {
  if (/(dor|doi|doendo)/.test(n)) {
    const mapa = { cabeca: 'cefaleia tensional, enxaqueca ou sinusite', barriga: 'gastrite, cólica ou indigestão', costas: 'tensão muscular ou problema postural', pescoco: 'torcicolo ou tensão muscular', joelho: 'artrose ou lesão', peito: 'pode ser cardíaco, avalie com médico urgente!' };
    for (const [parte, causa] of Object.entries(mapa)) {
      if (n.includes(parte)) {
        const isEmg = parte === 'peito';
        return { txt: `Dor no **${parte}** pode indicar: ${causa}.\n\n**Primeiros cuidados:** Repouso · Compressa fria nas primeiras 48h, quente depois · Ibuprofeno 400mg ou Dipirona.\n\n${isEmg ? '🚨 **Dor no peito com falta de ar: SAMU 192 imediatamente!**' : '⚠️ Dor intensa, crescente ou persistente: consulte um médico.'}\n\nHá quanto tempo está com essa dor?`, src: 'Base Médica', card: null, fala: `Dor no ${parte} pode indicar ${causa.split(',')[0]}. Aplique compressa, descanse e use Ibuprofeno ou Dipirona. Me conta há quanto tempo está com essa dor?`, emg: isEmg };
      }
    }
  }
  if (/(cansaco|cansada|cansado|sem energia|fraqueza|fadiga)/.test(n))
    return { txt: `Cansaço persistente pode ter várias causas! 🔍\n\n**Mais comuns:**\n- 😴 Privação de sono (< 7h/noite)\n- 💧 Desidratação\n- 🩸 Anemia (falta de ferro)\n- ☀️ Deficiência de Vitamina D\n- 🦋 Hipotireoidismo\n- 🧠 Depressão ou ansiedade\n\n**O que fazer:** 7-9h de sono · Beber mais água · Exames: Hemograma, Ferritina, Vitamina D, TSH\n\nHá quanto tempo está assim?`, src: 'Base Médica', card: null, fala: 'Cansaço persistente pode ser causado por privação de sono, desidratação, anemia por falta de ferro, deficiência de vitamina D, hipotireoidismo ou depressão. Recomendo fazer exames de hemograma, ferritina, vitamina D e TSH. Há quanto tempo você está assim?', emg: false };

  const sugestoes = ['"o que é diabetes?"', '"calorias do frango"', '"exercício para emagrecer"', '"vitamina D"', '"como dormir melhor?"', '"remédio para azia"'];
  return {
    txt: `Hmm, não tenho certeza se entendi bem. 🤔\n\nPosso ajudar com:\n- 🩺 **Saúde:** doenças, sintomas, remédios\n- 🥗 **Nutrição:** calorias, alimentos, dietas\n- 🏃 **Exercícios:** treinos por objetivo\n- 🧠 **Saúde mental:** ansiedade, depressão, estresse\n- 📊 **Calculadoras:** IMC, hidratação, calorias\n- 💙 **Conversa:** estou aqui para ouvir você!\n\nTente: *${sugestoes[Math.floor(Math.random() * sugestoes.length)]}* 😊`,
    src: '', card: null,
    fala: 'Não entendi bem. Pode reformular? Estou aqui para ajudar com saúde, remédios, nutrição, exercícios ou qualquer coisa que precisar.',
    emg: false
  };
}

/* ═══════════════════════════════════════
   ENVIO PRINCIPAL
═══════════════════════════════════════ */
async function enviar() {
  const inp = document.getElementById('perg');
  const txt = inp?.value.trim();
  if (!txt || document.getElementById('sbtn')?.disabled) return;
  inp.value = ''; inp.style.height = 'auto';
  document.getElementById('sbtn').disabled = true;
  addMsg(txt, 'user');
  addTyping();
  let result = null;
  try { result = await rotear(txt); }
  catch (e) { console.error('Baymax:', e); result = gerarRespostaLocal(txt, norm(txt)); }
  rmTy(); clrSt();
  addMsg(result.txt, 'bot', result.src || '', result.card || null, result.emg || false, result.mood || '');
  if (result.fala) falar(result.fala);
  document.getElementById('sbtn').disabled = false;
}

/* ═══════════════════════════════════════
   INIT
═══════════════════════════════════════ */
window.addEventListener('load', () => {
  /* Pré-carrega vozes nativas */
  if (window.speechSynthesis) {
    window.speechSynthesis.getVoices();
    window.speechSynthesis.onvoiceschanged = () => window.speechSynthesis.getVoices();
  }

  /* Testa se Puter.js foi carregado */
  setTimeout(() => {
    if (typeof puter === 'undefined') {
      puterOk = false;
      console.info('Puter.js não encontrado, usando voz nativa.');
    }
  }, 2000);

  /* Altura dinâmica para mobile */
  function fixH() {
    const sels = ['header', '.vbar', '#sugs', '#sbar', '.iarea'];
    const used = sels.reduce((s, sel) => { const e = document.querySelector(sel); return s + (e ? e.offsetHeight : 0); }, 0);
    const c = document.getElementById('chat');
    if (c) c.style.maxHeight = (window.innerHeight - used - 2) + 'px';
  }
  window.addEventListener('resize', fixH);
  setTimeout(fixH, 80);

  /* Mensagem de boas-vindas */
  setTimeout(() => {
    const h = new Date().getHours();
    const G  = h < 12 ? '☀️ Bom dia' : h < 18 ? '🌤️ Boa tarde' : '🌙 Boa noite';
    const Gv = h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
    addMsg(`${G}! Eu sou o **Baymax**, seu assistente pessoal de saúde e bem-estar. 🤖❤️\n\nEstou aqui para te ajudar com **saúde, doenças, remédios, nutrição, exercícios, vitaminas, IMC** e muito mais.\n\nTambém estou aqui se você precisar de **apoio emocional** ou só quiser **conversar**. 💙\n\nComo posso cuidar de você hoje?`, 'bot', '');
    document.addEventListener('click', function falaIntro() {
      falar(`${Gv}! Eu sou o Baymax, seu assistente pessoal de saúde. Estou aqui para cuidar de você com muito carinho!`);
      document.removeEventListener('click', falaIntro);
    }, { once: true });
  }, 500);
});