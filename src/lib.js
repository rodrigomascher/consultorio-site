// Funções de apoio: segurança, textos padrão, horários e login.

export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers },
  });

export const SITE_CSP =
  "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; " +
  "frame-ancestors 'none'; base-uri 'none'; form-action 'self'";

export const htmlResponse = (body, status = 200, extra = {}) =>
  new Response(body, {
    status,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'content-security-policy': SITE_CSP,
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'strict-origin-when-cross-origin',
      ...extra,
    },
  });

// ---------------------------------------------------------------------------
// Textos e configurações editáveis. Os valores abaixo são APENAS exemplos:
// tudo é trocado pelo painel em /admin.
// ---------------------------------------------------------------------------
export const SETTING_GROUPS = [
  {
    group: 'Identidade',
    fields: [
      { key: 'site_name', label: 'Nome do site', type: 'text' },
      { key: 'doctor_name', label: 'Nome da profissional', type: 'text' },
      { key: 'specialty', label: 'Especialidade', type: 'text' },
      { key: 'registration', label: 'Registro profissional (ex.: CRM)', type: 'text' },
      { key: 'meta_description', label: 'Descrição para o Google (até 160 caracteres)', type: 'textarea', rows: 3 },
    ],
  },
  {
    group: 'Página inicial',
    fields: [
      { key: 'hero_title', label: 'Título principal', type: 'text' },
      { key: 'hero_subtitle', label: 'Subtítulo', type: 'textarea', rows: 3 },
      { key: 'hero_cta', label: 'Texto do botão', type: 'text' },
      { key: 'about_title', label: 'Título da seção "Sobre"', type: 'text' },
      { key: 'about_text', label: 'Texto "Sobre" (linha em branco separa parágrafos)', type: 'textarea', rows: 10 },
      { key: 'services_title', label: 'Título da seção de atendimentos', type: 'text' },
      {
        key: 'services',
        label: 'Atendimentos (um por linha, no formato: Título | Descrição)',
        type: 'textarea',
        rows: 8,
      },
    ],
  },
  {
    group: 'Contato',
    fields: [
      { key: 'address', label: 'Endereço', type: 'text' },
      { key: 'city', label: 'Cidade / UF', type: 'text' },
      { key: 'phone', label: 'Telefone', type: 'text' },
      { key: 'whatsapp', label: 'WhatsApp (com DDD, só números)', type: 'text' },
      { key: 'email', label: 'E-mail', type: 'text' },
      { key: 'hours_text', label: 'Horário de atendimento (texto livre)', type: 'text' },
      { key: 'instagram', label: 'Instagram (endereço completo, opcional)', type: 'text' },
      { key: 'footer_note', label: 'Nota do rodapé', type: 'textarea', rows: 3 },
    ],
  },
  {
    group: 'Agenda',
    fields: [
      { key: 'work_days', label: 'Dias de atendimento (0=dom, 1=seg … 6=sáb, separados por vírgula)', type: 'text' },
      { key: 'work_start', label: 'Início do expediente (HH:MM)', type: 'text' },
      { key: 'work_end', label: 'Fim do expediente (HH:MM)', type: 'text' },
      { key: 'lunch_start', label: 'Início do intervalo (vazio = sem intervalo)', type: 'text' },
      { key: 'lunch_end', label: 'Fim do intervalo', type: 'text' },
      { key: 'slot_minutes', label: 'Duração de cada consulta (minutos)', type: 'text' },
      { key: 'max_days_ahead', label: 'Quantos dias à frente aceitar agendamentos', type: 'text' },
      { key: 'blocked_dates', label: 'Datas bloqueadas (AAAA-MM-DD, separadas por vírgula ou linha)', type: 'textarea', rows: 3 },
    ],
  },
];

export const DEFAULTS = {
  site_name: 'Consultório Exemplo',
  doctor_name: 'Dra. Nome Sobrenome',
  specialty: 'Sua especialidade',
  registration: 'CRM 000000',
  meta_description: 'Atendimento clínico com escuta atenta e cuidado individual. Agende sua consulta online.',
  hero_title: 'Cuidado atento, no seu tempo',
  hero_subtitle: 'Atendimento individual, com escuta, clareza e acompanhamento próximo. Agende sua consulta pelo site.',
  hero_cta: 'Agendar consulta',
  about_title: 'Sobre',
  about_text:
    'Escreva aqui sua apresentação profissional: formação, áreas de interesse e como é o seu atendimento.\n\nUse uma linha em branco para separar parágrafos.',
  services_title: 'Como posso ajudar',
  services:
    'Primeira consulta | Uma conversa completa para entender sua história e definir o plano de cuidado.\nRetorno | Acompanhamento da evolução e ajustes do plano.\nConsulta online | Atendimento por vídeo, quando for possível.',
  address: '',
  city: '',
  phone: '',
  whatsapp: '',
  email: '',
  hours_text: 'Segunda a sexta, das 9h às 18h',
  instagram: '',
  footer_note: '',
  work_days: '1,2,3,4,5',
  work_start: '09:00',
  work_end: '18:00',
  lunch_start: '12:00',
  lunch_end: '13:00',
  slot_minutes: '30',
  max_days_ahead: '60',
  blocked_dates: '',
};

export async function getSettings(DB) {
  const { results } = await DB.prepare('SELECT key, value FROM settings').all();
  const s = { ...DEFAULTS };
  for (const r of results) if (r.key in DEFAULTS) s[r.key] = r.value;
  return s;
}

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
// Valida os campos da agenda antes de salvar. Devolve mensagem de erro ou null.
export function validateSettings(v) {
  if ('work_days' in v && !/^[0-6](\s*,\s*[0-6])*$/.test(v.work_days.trim()))
    return 'Dias de atendimento: use números de 0 a 6 separados por vírgula (ex.: 1,2,3,4,5).';
  for (const k of ['work_start', 'work_end'])
    if (k in v && !HHMM.test(v[k].trim())) return 'Horários devem estar no formato HH:MM (ex.: 09:00).';
  for (const k of ['lunch_start', 'lunch_end'])
    if (k in v && v[k].trim() !== '' && !HHMM.test(v[k].trim())) return 'Intervalo: use HH:MM ou deixe vazio.';
  if ('slot_minutes' in v && !(+v.slot_minutes >= 10 && +v.slot_minutes <= 240))
    return 'Duração da consulta: entre 10 e 240 minutos.';
  if ('max_days_ahead' in v && !(+v.max_days_ahead >= 1 && +v.max_days_ahead <= 365))
    return 'Dias à frente: entre 1 e 365.';
  if ('blocked_dates' in v) {
    const bad = v.blocked_dates.split(/[\s,;]+/).filter(Boolean).find((d) => !/^\d{4}-\d{2}-\d{2}$/.test(d));
    if (bad) return `Data bloqueada inválida: ${bad}. Use AAAA-MM-DD.`;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Texto simples → HTML seguro (parágrafos, **negrito**, *itálico*, links, # títulos, - listas)
// ---------------------------------------------------------------------------
function inline(s) {
  s = esc(s);
  s = s.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\*(.+?)\*/g, '<em>$1</em>');
  return s.replace(
    /\[([^\]]+)\]\((https?:\/\/[^\s)]+|\/[^\s)]*)\)/g,
    '<a href="$2" rel="noopener noreferrer">$1</a>',
  );
}
export function md(src) {
  return String(src ?? '')
    .replace(/\r/g, '')
    .split(/\n{2,}/)
    .map((b) => {
      b = b.trim();
      if (!b) return '';
      const h = b.match(/^(#{1,3})\s+(.*)$/);
      if (h) return `<h${h[1].length + 1}>${inline(h[2])}</h${h[1].length + 1}>`;
      if (/^[-*]\s/.test(b))
        return '<ul>' + b.split('\n').map((l) => `<li>${inline(l.replace(/^[-*]\s+/, ''))}</li>`).join('') + '</ul>';
      return `<p>${inline(b).replace(/\n/g, '<br>')}</p>`;
    })
    .join('\n');
}

export function slugify(t) {
  return (
    String(t)
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 80) || 'post'
  );
}

// ---------------------------------------------------------------------------
// Horários disponíveis (fuso de São Paulo)
// ---------------------------------------------------------------------------
export function spNow() {
  const s = new Date().toLocaleString('sv-SE', { timeZone: 'America/Sao_Paulo' }); // "2026-12-19 18:57:00"
  return { date: s.slice(0, 10), time: s.slice(11, 16) };
}
const toMin = (t) => {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
};
const fmt = (m) => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');

export function daySlots(s, date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return [];
  const d = new Date(date + 'T12:00:00Z');
  if (isNaN(d) || d.toISOString().slice(0, 10) !== date) return [];
  if (!s.work_days.split(',').map((x) => x.trim()).includes(String(d.getUTCDay()))) return [];
  if (s.blocked_dates.split(/[\s,;]+/).includes(date)) return [];
  const now = spNow();
  if (date < now.date) return [];
  const last = new Date(now.date + 'T12:00:00Z');
  last.setUTCDate(last.getUTCDate() + (+s.max_days_ahead || 60));
  if (date > last.toISOString().slice(0, 10)) return [];

  const step = Math.max(10, +s.slot_minutes || 30);
  const end = toMin(s.work_end);
  const ls = s.lunch_start.trim() ? toMin(s.lunch_start) : -1;
  const le = s.lunch_end.trim() ? toMin(s.lunch_end) : -1;
  const out = [];
  for (let t = toMin(s.work_start); t + step <= end; t += step) {
    if (ls >= 0 && le > ls && t < le && t + step > ls) continue;
    if (date === now.date && t < toMin(now.time) + 60) continue; // 1h de antecedência
    out.push(fmt(t));
  }
  return out;
}

export async function freeSlots(DB, s, date) {
  const all = daySlots(s, date);
  if (!all.length) return [];
  const { results } = await DB.prepare(
    "SELECT time FROM appointments WHERE date = ? AND status IN ('pendente','confirmado')",
  )
    .bind(date)
    .all();
  const taken = new Set(results.map((r) => r.time));
  return all.filter((t) => !taken.has(t));
}

// ---------------------------------------------------------------------------
// Limite de tentativas por IP
// ---------------------------------------------------------------------------
export const clientIp = (req) => req.headers.get('cf-connecting-ip') || 'local';

export async function tooMany(DB, ip, kind, max, windowMs) {
  const since = Date.now() - windowMs;
  const r = await DB.prepare('SELECT COUNT(*) AS n FROM hits WHERE ip = ? AND kind = ? AND ts > ?')
    .bind(ip, kind, since)
    .first();
  return r.n >= max;
}
export async function addHit(DB, ip, kind) {
  await DB.batch([
    DB.prepare('INSERT INTO hits(ip, kind, ts) VALUES(?,?,?)').bind(ip, kind, Date.now()),
    DB.prepare('DELETE FROM hits WHERE ts < ?').bind(Date.now() - 864e5),
  ]);
}

// ---------------------------------------------------------------------------
// Senha e sessão
// ---------------------------------------------------------------------------
const te = new TextEncoder();
const toHex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
const fromHex = (h) => new Uint8Array(h.match(/../g).map((x) => parseInt(x, 16)));

export async function hashPassword(pw, saltHex) {
  const salt = saltHex ? fromHex(saltHex) : crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', te.encode(pw), 'PBKDF2', false, ['deriveBits']);
  // 100.000 é o máximo de iterações aceito pelo Workers
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' }, key, 256);
  return { salt: toHex(salt), hash: toHex(bits) };
}
export function safeEqual(a, b) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
const sha256 = async (s) => toHex(await crypto.subtle.digest('SHA-256', te.encode(s)));

export async function createSession(DB, userId) {
  const token = toHex(crypto.getRandomValues(new Uint8Array(32)));
  await DB.prepare('INSERT INTO sessions(token_hash, user_id, expires_at) VALUES(?,?,?)')
    .bind(await sha256(token), userId, Date.now() + 7 * 864e5)
    .run();
  await DB.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(Date.now()).run();
  return token;
}
export const sessionCookie = (token, maxAge = 604800) =>
  `sid=${token}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${maxAge}`;

export async function getSession(DB, request) {
  const m = (request.headers.get('cookie') || '').match(/(?:^|;\s*)sid=([a-f0-9]{64})/);
  if (!m) return null;
  const tokenHash = await sha256(m[1]);
  const row = await DB.prepare(
    'SELECT s.user_id AS userId, u.email FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?',
  )
    .bind(tokenHash, Date.now())
    .first();
  return row ? { ...row, tokenHash } : null;
}
