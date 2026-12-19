// API do painel administrativo. Tudo (menos /state, /login e /setup) exige sessão.
import {
  json, DEFAULTS, SETTING_GROUPS, getSettings, validateSettings, slugify,
  hashPassword, safeEqual, createSession, sessionCookie, getSession,
  clientIp, tooMany, addHit,
} from './lib.js';

// Limite por foto: o D1 aceita até 2 MB por linha, e o base64 aumenta o tamanho em ~33%.
// O painel já reduz as fotos antes de enviar, então na prática ficam em 150-400 KB.
const MAX_IMG = 1300 * 1024;

function toBase64(buf) {
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
const SECTIONS = ['principal', 'sobre', 'galeria', 'blog'];
const STATUSES = ['pendente', 'confirmado', 'cancelado', 'concluido'];

function sniffImage(buf) {
  const b = new Uint8Array(buf.slice(0, 12));
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return ['jpg', 'image/jpeg'];
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return ['png', 'image/png'];
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38) return ['gif', 'image/gif'];
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50)
    return ['webp', 'image/webp'];
  return null;
}

const str = (v, max) => String(v ?? '').trim().slice(0, max);
const bad = (msg, status = 400) => json({ error: msg }, status);

export async function adminApi(request, env, url) {
  const DB = env.DB;
  const route = url.pathname.slice('/api/admin'.length); // ex.: "/posts/3"
  const method = request.method;
  const mutating = method !== 'GET' && method !== 'HEAD';

  // Defesa contra CSRF: o painel envia este cabeçalho; formulários de outros sites não conseguem.
  if (mutating && request.headers.get('x-requested-with') !== 'admin') return bad('Requisição inválida', 403);

  const usersCount = async () => (await DB.prepare('SELECT COUNT(*) AS n FROM users').first()).n;
  const readJson = async () => {
    try {
      return await request.json();
    } catch {
      return null;
    }
  };

  // ------------------------------ sem login ------------------------------
  if (route === '/state' && method === 'GET') {
    const session = await getSession(DB, request);
    return json({ needsSetup: (await usersCount()) === 0, loggedIn: !!session, email: session?.email || null });
  }

  if (route === '/setup' && method === 'POST') {
    if ((await usersCount()) > 0) return bad('O painel já foi configurado.', 403);
    const ip = clientIp(request);
    if (await tooMany(DB, ip, 'setup', 10, 900e3)) return bad('Muitas tentativas. Aguarde alguns minutos.', 429);
    const b = await readJson();
    if (!b) return bad('Requisição inválida');
    const expected = env.SETUP_TOKEN || '';
    if (expected.length < 16 || !safeEqual(String(b.token || ''), expected)) {
      await addHit(DB, ip, 'setup');
      return bad('Código de instalação incorreto.', 403);
    }
    const email = str(b.email, 120).toLowerCase();
    const password = String(b.password || '');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return bad('E-mail inválido.');
    if (password.length < 10) return bad('A senha deve ter pelo menos 10 caracteres.');
    const { salt, hash } = await hashPassword(password);
    const r = await DB.prepare('INSERT INTO users(email, pw_salt, pw_hash, created_at) VALUES(?,?,?,?)')
      .bind(email, salt, hash, Date.now())
      .run();
    const token = await createSession(DB, r.meta.last_row_id);
    return json({ ok: true }, 200, { 'set-cookie': sessionCookie(token) });
  }

  if (route === '/login' && method === 'POST') {
    const ip = clientIp(request);
    if (await tooMany(DB, ip, 'login', 8, 900e3)) return bad('Muitas tentativas. Aguarde 15 minutos.', 429);
    const b = await readJson();
    if (!b) return bad('Requisição inválida');
    const user = await DB.prepare('SELECT * FROM users WHERE email = ?').bind(str(b.email, 120).toLowerCase()).first();
    // Faz o cálculo mesmo sem usuário, para não revelar se o e-mail existe pelo tempo de resposta.
    const { hash } = await hashPassword(String(b.password || ''), user?.pw_salt || '00'.repeat(16));
    if (!user || !safeEqual(hash, user.pw_hash)) {
      await addHit(DB, ip, 'login');
      return bad('E-mail ou senha incorretos.', 401);
    }
    const token = await createSession(DB, user.id);
    return json({ ok: true }, 200, { 'set-cookie': sessionCookie(token) });
  }

  // ------------------------------ com login ------------------------------
  const session = await getSession(DB, request);
  if (!session) return bad('Sessão expirada. Entre novamente.', 401);

  if (route === '/logout' && method === 'POST') {
    await DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(session.tokenHash).run();
    return json({ ok: true }, 200, { 'set-cookie': sessionCookie('0'.repeat(64), 0) });
  }

  if (route === '/password' && method === 'POST') {
    const b = await readJson();
    if (!b) return bad('Requisição inválida');
    const user = await DB.prepare('SELECT * FROM users WHERE id = ?').bind(session.userId).first();
    const cur = await hashPassword(String(b.current || ''), user.pw_salt);
    if (!safeEqual(cur.hash, user.pw_hash)) return bad('Senha atual incorreta.', 403);
    const next = String(b.next || '');
    if (next.length < 10) return bad('A nova senha deve ter pelo menos 10 caracteres.');
    const { salt, hash } = await hashPassword(next);
    await DB.batch([
      DB.prepare('UPDATE users SET pw_salt = ?, pw_hash = ? WHERE id = ?').bind(salt, hash, user.id),
      DB.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?').bind(user.id, session.tokenHash),
    ]);
    return json({ ok: true });
  }

  // ------------------------------ textos ------------------------------
  if (route === '/settings' && method === 'GET')
    return json({ groups: SETTING_GROUPS, values: await getSettings(DB) });

  if (route === '/settings' && method === 'PUT') {
    const b = await readJson();
    if (!b || typeof b !== 'object') return bad('Requisição inválida');
    const vals = {};
    for (const [k, v] of Object.entries(b)) if (k in DEFAULTS) vals[k] = String(v ?? '').slice(0, 10000);
    const err = validateSettings(vals);
    if (err) return bad(err);
    const stmts = Object.entries(vals).map(([k, v]) =>
      DB.prepare('INSERT INTO settings(key, value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').bind(k, v),
    );
    if (stmts.length) await DB.batch(stmts);
    return json({ ok: true });
  }

  // ------------------------------ fotos ------------------------------
  if (route === '/photos' && method === 'GET') {
    const { results } = await DB.prepare('SELECT id, key, alt, section, sort FROM photos ORDER BY section, sort, id').all();
    return json({ photos: results });
  }

  if (route === '/photos' && method === 'POST') {
    const form = await request.formData();
    const file = form.get('file');
    if (!file || typeof file === 'string' || !file.size) return bad('Escolha uma imagem.');
    if (file.size > MAX_IMG) return bad('Imagem muito grande mesmo depois de reduzida. Tente uma foto menor.');
    const buf = await file.arrayBuffer();
    const kind = sniffImage(buf);
    if (!kind) return bad('Formato não aceito. Use JPG, PNG, WebP ou GIF.');
    const section = SECTIONS.includes(form.get('section')) ? form.get('section') : 'galeria';
    const key = `${crypto.randomUUID()}.${kind[0]}`;
    const r = await DB.prepare('INSERT INTO photos(key, mime, data, alt, section, sort, created_at) VALUES(?,?,?,?,?,?,?)')
      .bind(key, kind[1], toBase64(buf), str(form.get('alt'), 200), section, 0, Date.now())
      .run();
    return json({ ok: true, id: r.meta.last_row_id });
  }

  let m = route.match(/^\/photos\/(\d+)$/);
  if (m && method === 'PUT') {
    const b = await readJson();
    if (!b) return bad('Requisição inválida');
    const section = SECTIONS.includes(b.section) ? b.section : 'galeria';
    await DB.prepare('UPDATE photos SET alt = ?, section = ?, sort = ? WHERE id = ?')
      .bind(str(b.alt, 200), section, Math.trunc(+b.sort || 0), +m[1])
      .run();
    return json({ ok: true });
  }
  if (m && method === 'DELETE') {
    const p = await DB.prepare('SELECT key FROM photos WHERE id = ?').bind(+m[1]).first();
    if (!p) return bad('Foto não encontrada.', 404);
    await DB.prepare('DELETE FROM photos WHERE id = ?').bind(+m[1]).run();
    // Limpa a cópia guardada no cache deste data center da Cloudflare.
    await caches.default.delete(new Request(url.origin + '/media/' + p.key));
    return json({ ok: true });
  }

  // ------------------------------ blog ------------------------------
  if (route === '/posts' && method === 'GET') {
    const { results } = await DB.prepare(
      'SELECT id, slug, title, excerpt, body, cover_photo_id, published, published_at, updated_at FROM posts ORDER BY updated_at DESC',
    ).all();
    return json({ posts: results });
  }

  const savePost = async (id, b) => {
    const title = str(b.title, 160);
    if (!title) return bad('Informe o título.');
    const cover = b.cover_photo_id ? +b.cover_photo_id : null;
    const published = b.published ? 1 : 0;
    const now = Date.now();
    if (id) {
      const cur = await DB.prepare('SELECT published, published_at FROM posts WHERE id = ?').bind(id).first();
      if (!cur) return bad('Post não encontrado.', 404);
      const pubAt = published ? cur.published_at || now : cur.published_at;
      await DB.prepare(
        'UPDATE posts SET title=?, excerpt=?, body=?, cover_photo_id=?, published=?, published_at=?, updated_at=? WHERE id=?',
      )
        .bind(title, str(b.excerpt, 300), str(b.body, 60000), cover, published, pubAt, now, id)
        .run();
      return json({ ok: true, id });
    }
    let slug = slugify(title);
    for (let i = 2; await DB.prepare('SELECT 1 FROM posts WHERE slug = ?').bind(slug).first(); i++)
      slug = `${slugify(title)}-${i}`;
    const r = await DB.prepare(
      'INSERT INTO posts(slug, title, excerpt, body, cover_photo_id, published, published_at, updated_at) VALUES(?,?,?,?,?,?,?,?)',
    )
      .bind(slug, title, str(b.excerpt, 300), str(b.body, 60000), cover, published, published ? now : null, now)
      .run();
    return json({ ok: true, id: r.meta.last_row_id });
  };

  if (route === '/posts' && method === 'POST') {
    const b = await readJson();
    return b ? savePost(null, b) : bad('Requisição inválida');
  }
  m = route.match(/^\/posts\/(\d+)$/);
  if (m && method === 'PUT') {
    const b = await readJson();
    return b ? savePost(+m[1], b) : bad('Requisição inválida');
  }
  if (m && method === 'DELETE') {
    await DB.prepare('DELETE FROM posts WHERE id = ?').bind(+m[1]).run();
    return json({ ok: true });
  }

  // ------------------------------ agendamentos ------------------------------
  if (route === '/appointments' && method === 'GET') {
    const { results } = await DB.prepare(
      'SELECT id, name, phone, email, date, time, reason, status, created_at FROM appointments ORDER BY date DESC, time DESC LIMIT 500',
    ).all();
    return json({ appointments: results });
  }
  m = route.match(/^\/appointments\/(\d+)$/);
  if (m && method === 'PUT') {
    const b = await readJson();
    if (!b || !STATUSES.includes(b.status)) return bad('Status inválido.');
    try {
      await DB.prepare('UPDATE appointments SET status = ? WHERE id = ?').bind(b.status, +m[1]).run();
    } catch (e) {
      if (String(e).includes('UNIQUE')) return bad('Já existe outro agendamento ativo nesse horário.', 409);
      throw e;
    }
    return json({ ok: true });
  }
  if (m && method === 'DELETE') {
    await DB.prepare('DELETE FROM appointments WHERE id = ?').bind(+m[1]).run();
    return json({ ok: true });
  }

  // ------------------------------ mensagens ------------------------------
  if (route === '/messages' && method === 'GET') {
    const { results } = await DB.prepare(
      'SELECT id, name, email, phone, body, is_read, created_at FROM messages ORDER BY created_at DESC LIMIT 500',
    ).all();
    return json({ messages: results });
  }
  m = route.match(/^\/messages\/(\d+)$/);
  if (m && method === 'PUT') {
    const b = await readJson();
    await DB.prepare('UPDATE messages SET is_read = ? WHERE id = ?').bind(b?.is_read ? 1 : 0, +m[1]).run();
    return json({ ok: true });
  }
  if (m && method === 'DELETE') {
    await DB.prepare('DELETE FROM messages WHERE id = ?').bind(+m[1]).run();
    return json({ ok: true });
  }

  return bad('Não encontrado', 404);
}
