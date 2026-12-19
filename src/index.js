import { json, getSettings, freeSlots, daySlots, clientIp, tooMany, addHit } from './lib.js';
import { sitePage } from './site.js';
import { adminApi } from './admin-api.js';

const MEDIA_KEY = /^[a-f0-9-]{36}\.(jpg|png|webp|gif)$/;

function fromBase64(s) {
  // Método nativo (rápido) quando existir; senão, conversão manual.
  if (typeof Uint8Array.fromBase64 === 'function') return Uint8Array.fromBase64(s);
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

// As fotos ficam no banco. Para não repetir a leitura e a conversão a cada visita,
// a resposta é guardada no cache da Cloudflare e o navegador também guarda por 1 ano
// (o nome do arquivo é único; ao trocar a foto, o endereço muda).
async function media(env, ctx, request, path) {
  const key = path.slice('/media/'.length);
  if (!MEDIA_KEY.test(key)) return new Response('Não encontrado', { status: 404 });
  const cache = caches.default;
  const cacheKey = new Request(new URL(request.url).origin + path);
  const hit = await cache.match(cacheKey);
  if (hit) return hit;

  const row = await env.DB.prepare('SELECT mime, data FROM photos WHERE key = ?').bind(key).first();
  if (!row) return new Response('Não encontrado', { status: 404 });
  const res = new Response(fromBase64(row.data), {
    headers: {
      'content-type': row.mime,
      'cache-control': 'public, max-age=31536000, immutable',
      'x-content-type-options': 'nosniff',
    },
  });
  ctx.waitUntil(cache.put(cacheKey, res.clone()));
  return res;
}

const clean = (v, max) => String(v ?? '').trim().slice(0, max);
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function publicApi(request, env, url) {
  const path = url.pathname;

  if (path === '/api/slots' && request.method === 'GET') {
    const s = await getSettings(env.DB);
    return json({ slots: await freeSlots(env.DB, s, url.searchParams.get('date') || '') });
  }

  if (request.method !== 'POST') return json({ error: 'Método não permitido' }, 405);
  if (!(request.headers.get('content-type') || '').includes('application/json'))
    return json({ error: 'Requisição inválida' }, 400);
  let b;
  try {
    b = await request.json();
  } catch {
    return json({ error: 'Requisição inválida' }, 400);
  }
  // Campo-isca: robôs preenchem, pessoas não. Responde "ok" sem salvar nada.
  if (b.website) return json({ ok: true });

  const ip = clientIp(request);
  if (await tooMany(env.DB, ip, 'form', 10, 3600e3))
    return json({ error: 'Muitas tentativas. Tente novamente mais tarde.' }, 429);

  const name = clean(b.name, 100);
  const phone = clean(b.phone, 20);
  const email = clean(b.email, 120);
  if (name.length < 2) return json({ error: 'Informe seu nome.' }, 400);
  if (email && !EMAIL.test(email)) return json({ error: 'E-mail inválido.' }, 400);

  if (path === '/api/book') {
    if (phone.replace(/\D/g, '').length < 10) return json({ error: 'Informe um telefone com DDD.' }, 400);
    const date = clean(b.date, 10);
    const time = clean(b.time, 5);
    const s = await getSettings(env.DB);
    if (!daySlots(s, date).includes(time)) return json({ error: 'Horário indisponível. Escolha outro.' }, 400);
    try {
      await env.DB.prepare(
        'INSERT INTO appointments(name, phone, email, date, time, reason, status, created_at) VALUES(?,?,?,?,?,?,?,?)',
      )
        .bind(name, phone, email, date, time, clean(b.reason, 1000), 'pendente', Date.now())
        .run();
    } catch (e) {
      if (String(e).includes('UNIQUE')) return json({ error: 'Esse horário acabou de ser reservado. Escolha outro.' }, 409);
      throw e;
    }
    await addHit(env.DB, ip, 'form');
    return json({ ok: true });
  }

  if (path === '/api/contact') {
    const body = clean(b.body, 3000);
    if (body.length < 3) return json({ error: 'Escreva sua mensagem.' }, 400);
    if (!email && phone.replace(/\D/g, '').length < 10)
      return json({ error: 'Informe um e-mail ou telefone para retorno.' }, 400);
    await env.DB.prepare('INSERT INTO messages(name, email, phone, body, created_at) VALUES(?,?,?,?,?)')
      .bind(name, email, phone, body, Date.now())
      .run();
    await addHit(env.DB, ip, 'form');
    return json({ ok: true });
  }

  return json({ error: 'Não encontrado' }, 404);
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const p = url.pathname;
    try {
      if (p.startsWith('/api/admin/')) return await adminApi(request, env, url);
      if (p.startsWith('/api/')) return await publicApi(request, env, url);
      if (p.startsWith('/media/')) return await media(env, ctx, request, p);
      return await sitePage(request, env, url);
    } catch (e) {
      console.error(e);
      return json({ error: 'Erro interno. Tente novamente.' }, 500);
    }
  },
};
