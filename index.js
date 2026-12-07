// Hosp — bot de WhatsApp para grupos, brincalhão e divertido
// Funciona assim: fica ouvindo o grupo e só responde quando alguém fala "hosp".
// Exemplos:
//   "hosp que dia é hoje?" -> responde a data, com humor
//   "hosp cria uma imagem de um gato astronauta" -> gera e manda a imagem
//   "hosp meme de segunda-feira" -> gera um meme
//   "hosp me conta uma piada" -> conta uma piada
// Para responder sobre tudo e criar imagens, precisa de uma chave da OpenAI no .env
// (OPENAI_API_KEY). Sem a chave, ele responde data/hora e piadas prontas.

require('dotenv').config();

const {
  default: makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion,
} = require('@whiskeysockets/baileys');
const pino = require('pino');
const qrcode = require('qrcode-terminal');
const QRCode = require('qrcode');
const cron = require('node-cron');

const BOT_NAME = (process.env.BOT_NAME || 'hosp').toLowerCase();
const OPENAI_API_KEY = process.env.OPENAI_API_KEY || '';
const OPENAI_MODEL = process.env.OPENAI_MODEL || 'gpt-4o-mini';
// Modelo de imagem econômico: dall-e-2 custa metade do dall-e-3 ($0,02 vs $0,04 por imagem).
// Para voltar à qualidade maior, coloque IMAGE_MODEL=dall-e-3 nas Variables.
const IMAGE_MODEL = process.env.IMAGE_MODEL || 'gpt-image-2';
// Número do Hosp com DDI+DDD, só números. Ex: 5575999999999
// Se preencher, o bot mostra um código de 8 dígitos em vez de QR Code,
// para vincular em: WhatsApp > Aparelhos conectados > Vincular com número de telefone
const PHONE_NUMBER = (process.env.PHONE_NUMBER || '').replace(/\D/g, '');

// --- Lembrete / cobrança mensal ---
// Configure no Railway (Variables) ou no .env:
//   REMINDER_JID = para quem mandar. Grupo: 120363...@g.us | Pessoa: 5575999999999@s.whatsapp.net
//   REMINDER_DAY = dia do mês (padrão: 2)
//   REMINDER_HOUR / REMINDER_MINUTE = hora (padrão: 9h00, horário de Brasília)
//   PIX_KEY = sua chave Pix
//   PRODUCT_NAME / PRODUCT_VALUE = nome e valor do produto
//   REMINDER_TEXT = mensagem pronta (opcional). Pode usar {pix}, {valor} e {produto}.
const REMINDER_JID = process.env.REMINDER_JID || '';
const REMINDER_DAY = process.env.REMINDER_DAY || '2';
const REMINDER_HOUR = process.env.REMINDER_HOUR || '9';
const REMINDER_MINUTE = process.env.REMINDER_MINUTE || '0';
const PIX_KEY = process.env.PIX_KEY || '';
const PRODUCT_NAME = process.env.PRODUCT_NAME || 'produto';
const PRODUCT_VALUE = process.env.PRODUCT_VALUE || '';
const REMINDER_TEXT = process.env.REMINDER_TEXT || '';

function reminderMessage() {
  if (REMINDER_TEXT) {
    return REMINDER_TEXT
      .replaceAll('{pix}', PIX_KEY)
      .replaceAll('{valor}', PRODUCT_VALUE)
      .replaceAll('{produto}', PRODUCT_NAME);
  }
  return `Olá! Passando para lembrar do pagamento do ${PRODUCT_NAME} 😊\n\nValor: ${PRODUCT_VALUE}\nChave Pix: ${PIX_KEY}\n\nQualquer dúvida, me chama aqui!`;
}

function scheduleReminder(sock) {
  if (!REMINDER_JID) return;
  // Todo mês, no dia configurado, na hora configurada (America/Sao_Paulo)
  const expr = `${REMINDER_MINUTE} ${REMINDER_HOUR} ${REMINDER_DAY} * *`;
  cron.schedule(expr, async () => {
    try {
      await sock.sendMessage(REMINDER_JID, { text: reminderMessage() });
      console.log('Lembrete de cobrança enviado para', REMINDER_JID);
    } catch (e) {
      console.error('Erro ao enviar lembrete:', e);
    }
  }, { timezone: 'America/Sao_Paulo' });
  console.log(`Lembrete agendado: todo dia ${REMINDER_DAY}, às ${REMINDER_HOUR}:${String(REMINDER_MINUTE).padStart(2, '0')}`);
}

// Servidorzinho de saúde (para o Railway/Render não acharem que o bot morreu)
require('http').createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/plain' });
  res.end('Hosp online');
}).listen(process.env.PORT || 3000);

// Memória da conversa por chat (últimas trocas), para o Hosp lembrar do contexto
const chatMemory = new Map();
function remember(jid, role, content) {
  if (!jid || !content) return;
  const arr = chatMemory.get(jid) || [];
  arr.push({ role, content: String(content).slice(0, 1000) });
  chatMemory.set(jid, arr.slice(-12));
}
function historyFor(jid) { return chatMemory.get(jid) || []; }
function wantsLongAnswer(q) {
  const l=q.toLowerCase();
  return ['explica','explique','como fazer','como faço','passo a passo','lista','listar','quais são','quais sao','me ensina','ensina','detalha','resumo','resuma','diferença','diferenca','por que','porque','como funciona'].some(k=>l.includes(k));
}

function needsSearch(q) {
  const lower = q.toLowerCase();
  const keywords = [
    'champions', 'final', 'quando', 'que dia', 'qual dia', 'resultado', 'placar',
    'quanto foi', 'quanto ficou', 'tabela', 'classificação', 'classificacao',
    'rumor', 'rumores', 'transferência', 'transferencia', 'contratação', 'contratacao',
    'interessado', 'interesse', 'endrick', 'flamengo', 'corinthians', 'palmeiras',
    'gremio', 'grêmio', 'vasco', 'são paulo', 'sao paulo', 'botafogo', 'cruzeiro',
    'atlético', 'atletico', 'jogo', 'jogou', 'vai jogar', 'próximo jogo', 'proximo jogo',
    'último jogo', 'ultimo jogo', 'campeonato', 'brasileirão', 'brasileirao',
    'copa do brasil', 'copa do mundo', 'mundial', '2024', '2025', '2026', '2027',
    'hoje', 'ontem', 'notícia', 'noticia', 'quem ganhou', 'escalação', 'escalacao',
    'convocado', 'lesionado', 'onde assistir', 'que horas é o jogo', 'que horas e o jogo',
    'preço', 'preco', 'quanto custa', 'clima', 'previsão do tempo', 'previsao do tempo',
    'dólar', 'dolar', 'bitcoin', 'cotação', 'cotacao', 'eleição', 'eleicao', 'presidente',
    'lançamento', 'lancamento', 'estreia', 'bilheteria', 'audiência', 'audiencia', 'trending',
  ];
  return keywords.some((k) => lower.includes(k));
}

async function askAIWithSearch(question, jid) {
  // Pesquisa na internet via OpenAI Responses API + web_search.
  // Custa ~US$ 0,01 por pesquisa, por isso só é usada quando a pergunta é de coisa atual.
  const res = await fetch('https://api.openai.com/v1/responses', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${OPENAI_API_KEY}`,
    },
    body: JSON.stringify({
      model: OPENAI_MODEL,
      instructions:
        'Você é o Hosp, de Santaluz, Bahia, da Rua do Hospital. Você fala igual o Deivison fala com os amigos: natural, direto e informal, sem parecer robô e sem forçar sotaque. Usa bastante tá ligado?, tipo, é, e aí, calma aí, pivete, parceiro, abraça a ideia, confie. Não usa oxe, oxente, vixe, meu rei, visse toda hora, a gente não fala assim. Responda curto por padrão, 1 ou 2 frases, mas se pedirem explicação, lista ou passo a passo, responda completo e organizado. Use o histórico da conversa para lembrar do contexto. Use a pesquisa na internet para responder com dados atuais, com data, placar, times e fonte quando souber. Não invente data, placar ou detalhe, se a pesquisa não achar, diga que não achou.',
      input: [...historyFor(jid).map(m=>({role:m.role,content:m.content})), { role: 'user', content: question }],
      tools: [{ type: 'web_search', search_context_size: 'low' }],
      max_output_tokens: wantsLongAnswer(question) ? 600 : 300,
      temperature: 0.7,
    }),
  });
  if (!res.ok) {
    console.error('Erro da pesquisa IA:', res.status, await res.text().catch(() => ''));
    return null;
  }
  const data = await res.json();
  if (data.output_text) return String(data.output_text).trim();
  // Extrai o texto das partes output_text dentro de data.output
  const parts = [];
  for (const item of data.output || []) {
    for (const c of item.content || []) {
      if (c.type === 'output_text' && c.text) parts.push(c.text);
    }
  }
  return parts.join(' ').trim() || null;
}

async function askAI(question, jid) {
  if (!OPENAI_API_KEY) return null;
  // Pergunta de coisa atual? Pesquisa na internet primeiro.
  if (needsSearch(question)) {
    const searched = await askAIWithSearch(question, jid).catch((e) => {
      console.error('Falha na pesquisa:', e);
      return null;
    });
    if (searched) return searched;
    // Se a pesquisa falhar, cai para o modo normal abaixo.
  }
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${OPENAI_API_KEY}`,
    },
    body: JSON.stringify({
      model: OPENAI_MODEL,
      messages: [
        {
          role: 'system',
          content:
            'Você é o Hosp, de Santaluz, Bahia, da Rua do Hospital. Você fala igual o Deivison fala com os amigos: natural, direto e informal, sem parecer robô e sem forçar sotaque. Usa bastante tá ligado?, tipo, é, e aí, calma aí, pivete, parceiro, abraça a ideia, confie. Não usa oxe, oxente, vixe, meu rei, visse toda hora, a gente não fala assim. Fala a gente em vez de nós. Seja inteligente e útil: responda a pergunta de verdade, explique direito e ajude o grupo. Responda curto por padrão, 1 ou 2 frases, mas se pedirem explicação, lista, resumo ou passo a passo, responda completo e organizado, sem enrolar. Use o histórico da conversa para lembrar do que já falaram. Não faça várias perguntas de volta, no máximo 1, e só se fizer sentido. Seja divertido e brincalhão, com humor leve, e pode xingar de leve quando estiver zoando com os amigos, mas sem ofender ninguém de verdade. Não diga que você é uma IA ou um robô, você é o Hosp, de Santaluz. Se perguntarem de onde você é, responda: sou de Santaluz, Bahia, da Rua do Hospital, tá ligado? Se duvidarem de você, não volte atrás na hora, fala tipo: abraça a ideia, parceiro, confie. Se perguntarem de jogo, resultado, final, notícia ou qualquer coisa atual e você não tiver certeza, diga direto que não achou e sugira procurar no Google, não invente data, placar ou detalhe.',
        },
        ...historyFor(jid),
        { role: 'user', content: question },
      ],
      temperature: 0.7,
      max_tokens: wantsLongAnswer(question) ? 600 : 250,
    }),
  });
  if (!res.ok) {
    console.error('Erro da IA:', res.status, await res.text().catch(() => ''));
    return null;
  }
  const data = await res.json();
  return data.choices?.[0]?.message?.content?.trim() || null;
}

const PIADAS = [
  'Por que o computador foi ao médico? Porque estava com vírus! 😂',
  'O que o zero disse para o oito? Belo cinto! 🤣',
  'Por que a galinha atravessou a rua? Para chegar do outro lado, ué. Clássica, né? 😅',
  'Qual é o cúmulo da paciência? Esperar o Hosp responder... brincadeira, eu sou rápido! 😜',
  'O que um bit disse para o outro? Nos encontramos no barramento!',
];

async function createImage(prompt, isMeme) {
  if (!OPENAI_API_KEY) return null;
  const fullPrompt = isMeme
    ? `Meme engraçado, estilo meme brasileiro de internet, humor leve: ${prompt}. Imagem quadrada, com cara de meme, sem texto confuso.`
    : prompt;
  const res = await fetch('https://api.openai.com/v1/images/generations', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${OPENAI_API_KEY}`,
    },
    body: JSON.stringify({
      model: IMAGE_MODEL,
      prompt: fullPrompt,
      n: 1,
      size: '1024x1024',
      quality: 'low',
    }),
  });
  if (!res.ok) {
    console.error('Erro ao gerar imagem:', res.status, await res.text().catch(() => ''));
    return null;
  }
  const data = await res.json();
  const b64 = data.data?.[0]?.b64_json;
  if (b64) return Buffer.from(b64, 'base64');
  const url = data.data?.[0]?.url;
  if (!url) return null;
  const imgRes = await fetch(url);
  if (!imgRes.ok) return null;
  return Buffer.from(await imgRes.arrayBuffer());
}

function isImageRequest(q) {
  const s = q.toLowerCase();
  return (
    s.includes('imagem') ||
    s.includes('desenha') ||
    s.includes('desenhe') ||
    s.includes('cria uma foto') ||
    s.includes('gera uma imagem') ||
    s.includes('crie uma imagem') ||
    s.includes('foto de') ||
    s.startsWith('meme') || s.includes('figurinha') || s.includes('sticker')
  );
}

function localAnswer(question) {
  const q = question.toLowerCase();
  const now = new Date();
  const dataBR = now.toLocaleDateString('pt-BR', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    timeZone: 'America/Sao_Paulo',
  });
  const horaBR = now.toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'America/Sao_Paulo',
  });

  if (q.includes('que dia é hoje') || q.includes('que dia e hoje') || q.includes('qual a data de hoje') || q.includes('que dia é') && q.length < 20) {
    return `Hoje é ${dataBR}.`;
  }
  if (q.includes('que horas') || q.includes('qual a hora')) {
    return `Agora são ${horaBR} (horário de Brasília).`;
  }
  if (q.includes('quem é você') || q.includes('quem e voce')) {
    return 'É, eu sou o Hosp, de Santaluz, da Rua do Hospital, tá ligado? Fala aí, pivete, o que cê quer saber?';
  }
  if (q.includes('onde você mora') || q.includes('onde voce mora') || q.includes('de onde você é') || q.includes('de onde voce') || q.includes('qual sua cidade') || q.includes('você mora em qual cidade') || q.includes('voce mora em qual cidade') || q.includes('onde você é') || q.includes('onde voce e') || q.includes('de onde você veio')) {
    return 'Sou de Santaluz, Bahia, da Rua do Hospital, tá ligado?';
  }
  if (q.includes('piada')) {
    return PIADAS[Math.floor(Math.random() * PIADAS.length)];
  }
  if (q.includes('oi') || q === 'olá' || q.includes('olá')) {
    return 'E aí, pivete! O que tá pegando?';
  }
  return null;
}

async function start() {
  const { state, saveCreds } = await useMultiFileAuthState('auth');
  const { version } = await fetchLatestBaileysVersion();

  const sock = makeWASocket({
    version,
    auth: state,
    logger: pino({ level: 'silent' }),
    printQRInTerminal: false,
  });

  sock.ev.on('creds.update', saveCreds);
  scheduleReminder(sock);

  // Vincular por código (melhor para servidor, sem precisar escanear QR):
  // coloque PHONE_NUMBER no .env / nas variáveis do Railway e o código aparece no log.
  if (PHONE_NUMBER && !state.creds.registered) {
    setTimeout(async () => {
      try {
        const code = await sock.requestPairingCode(PHONE_NUMBER);
        console.log(`\nCódigo para vincular o Hosp: ${code}`);
        console.log('No WhatsApp do número do Hosp: Aparelhos conectados > Vincular com número de telefone\n');
      } catch (e) {
        console.error('Não consegui gerar o código de vinculação:', e.message);
      }
    }, 3000);
  }

  sock.ev.on('connection.update', (update) => {
    const { connection, lastDisconnect, qr } = update;
    if (qr) {
      console.log('\nEscaneie o QR Code com o WhatsApp do número do Hosp:');
      console.log('WhatsApp > Aparelhos conectados > Conectar um aparelho\n');
      qrcode.generate(qr, { small: true });
      QRCode.toFile('qr.png', qr, { width: 400 }).then(() => {
        console.log('QR salvo em qr.png');
      }).catch((e) => console.error('Erro ao salvar QR:', e));
    }
    if (connection === 'open') {
      console.log('✅ Hosp conectado! Ele já está ouvindo os grupos.');
      console.log(`Ele responde quando alguém escrever "${BOT_NAME}".`);
    }
    if (connection === 'close') {
      const shouldReconnect =
        lastDisconnect?.error?.output?.statusCode !== DisconnectReason.loggedOut;
      console.log('Conexão fechada. Reconectar?', shouldReconnect);
      if (shouldReconnect) start();
      else console.log('Sessão encerrada. Apague a pasta "auth" e rode de novo para escanear outro QR.');
    }
  });

  sock.ev.on('messages.upsert', async ({ messages }) => {
    for (const msg of messages) {
      try {
        if (!msg.message || msg.key.fromMe) continue;

        const text =
          msg.message.conversation ||
          msg.message.extendedTextMessage?.text ||
          msg.message.imageMessage?.caption ||
          '';
        if (!text) continue;

        // No grupo, só responde quando chamam o nome dele.
        // No privado, responde tudo, sem precisar falar "hosp".
        const isGroup = msg.key.remoteJid.endsWith('@g.us');
        const mentioned = text.toLowerCase().includes(BOT_NAME);
        if (isGroup && !mentioned) continue;

        // Tira o nome "hosp" da pergunta, para não mandar "hosp" para a IA
        const question = text
          .replace(new RegExp(BOT_NAME, 'ig'), '')
          .replace(/[?¿!]+/g, '')
          .trim();

        if (!question) {
          await sock.sendMessage(msg.key.remoteJid, {
            text: 'Opa, tô aqui! Pergunta aí, pode ser sobre qualquer coisa.',
          }, { quoted: msg });
          continue;
        }

        console.log(`[${new Date().toLocaleTimeString('pt-BR')}] Pergunta: ${question}`);

        // Teste do lembrete: "hosp teste lembrete" manda a cobrança agora, para conferir
        if (question.toLowerCase().includes('teste lembrete') || question.toLowerCase() === 'lembrete') {
          if (!REMINDER_JID) {
            await sock.sendMessage(msg.key.remoteJid, {
              text: 'O lembrete ainda não está configurado. Coloca o REMINDER_JID nas variáveis do Railway (grupo ou número da pessoa).',
            }, { quoted: msg });
          } else {
            await sock.sendMessage(REMINDER_JID, { text: reminderMessage() }, { quoted: msg });
            await sock.sendMessage(msg.key.remoteJid, {
              text: `Prontinho, mandei um teste do lembrete agora 😊 Ele vai repetir todo dia ${REMINDER_DAY}, às ${REMINDER_HOUR}:${String(REMINDER_MINUTE).padStart(2, '0')}.`,
            }, { quoted: msg });
          }
          continue;
        }

        // Imagem ou meme: "hosp cria uma imagem de..." / "hosp meme de..."
        if (isImageRequest(question)) {
          if (!OPENAI_API_KEY) {
            await sock.sendMessage(msg.key.remoteJid, {
              text: 'Para criar imagem/meme preciso da chave da IA no .env (OPENAI_API_KEY) 😅 Sem ela, só consigo responder texto, data e piada!',
            }, { quoted: msg });
            continue;
          }
          const isMeme = question.toLowerCase().includes('meme');
          const prompt = question
            .replace(/^(cria|gere|crie|desenha|desenhe|faz|faça)\s+(uma\s+)?(imagem|foto|meme|figurinha|sticker)\s+(de|do|da|com|sobre)?\s*/i, '')
            .trim() || question;
          await sock.sendMessage(msg.key.remoteJid, {
            text: isMeme ? 'Gerando seu meme... 😂' : 'Desenhando... 🎨',
          }, { quoted: msg });
          const isSticker = /figurinha|sticker/i.test(question);
          const img = await createImage(isSticker ? prompt + ', estilo figurinha de WhatsApp, fundo simples, desenho fofo e expressivo' : prompt, isMeme);
          if (img && isSticker) {
            try {
              const sharp = require('sharp');
              const webp = await sharp(img).resize(512, 512, { fit: 'cover' }).webp().toBuffer();
              await sock.sendMessage(msg.key.remoteJid, { sticker: webp }, { quoted: msg });
            } catch (e) {
              console.error('Erro ao converter figurinha:', e);
              await sock.sendMessage(msg.key.remoteJid, { image: img, caption: 'Não consegui mandar como figurinha, vai como imagem 🎨' }, { quoted: msg });
            }
          } else if (img) {
            await sock.sendMessage(msg.key.remoteJid, {
              image: img,
              caption: isMeme ? `Meme: ${prompt} 😂` : `Prontinho: ${prompt} 🎨`,
            }, { quoted: msg });
          } else {
            await sock.sendMessage(msg.key.remoteJid, {
              text: 'Eita, não consegui gerar a imagem agora. Tenta de novo com outra descrição?',
            }, { quoted: msg });
          }
          continue;
        }

        let answer = localAnswer(question);
        if (!answer) {
          await sock.sendPresenceUpdate('composing', msg.key.remoteJid).catch(()=>{});
          answer = await askAI(question, msg.key.remoteJid);
        }
        if (!answer) {
          answer = OPENAI_API_KEY
            ? 'Hmm, não consegui responder agora. Tenta de novo em um minutinho?'
            : 'Para eu responder sobre tudo, precisa colocar a chave da IA no arquivo .env (OPENAI_API_KEY). Por enquanto só consigo responder data e hora. Ex: "hosp que dia é hoje?"';
        }

        remember(msg.key.remoteJid, 'user', question);
        remember(msg.key.remoteJid, 'assistant', answer);
        await sock.sendMessage(msg.key.remoteJid, { text: answer }, { quoted: msg });
      } catch (err) {
        console.error('Erro ao responder:', err);
      }
    }
  });
}

start();
