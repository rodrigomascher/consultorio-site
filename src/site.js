// Páginas públicas, renderizadas no servidor a partir do banco.
import { esc, md, getSettings, htmlResponse } from './lib.js';

const photoUrl = (p) => `/media/${p.key}`;
const digits = (s) => String(s || '').replace(/\D/g, '');
const dateBR = (ts) =>
  new Date(ts).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: 'long', year: 'numeric' });

function layout(s, { title, desc, path, body, scripts = '' }) {
  const wa = digits(s.whatsapp);
  const fullTitle = title ? `${title} · ${s.site_name}` : `${s.site_name} · ${s.doctor_name}`;
  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(fullTitle)}</title>
<meta name="description" content="${esc(desc || s.meta_description)}">
<link rel="canonical" href="${esc(path)}">
<link rel="stylesheet" href="/site.css">
</head>
<body>
<header class="top">
  <div class="wrap bar">
    <a class="brand" href="/">${esc(s.doctor_name)}<small>${esc(s.specialty)}</small></a>
    <nav>
      <a href="/#sobre">Sobre</a>
      <a href="/#atendimentos">Atendimentos</a>
      <a href="/blog">Blog</a>
      <a href="/#contato">Contato</a>
      <a class="btn small" href="/#agendar">Agendar</a>
    </nav>
  </div>
</header>
<main>${body}</main>
<footer class="foot">
  <div class="wrap">
    <p><strong>${esc(s.doctor_name)}</strong> · ${esc(s.specialty)}${s.registration ? ' · ' + esc(s.registration) : ''}</p>
    ${s.footer_note ? `<p class="muted">${esc(s.footer_note)}</p>` : ''}
    <p class="muted">© ${new Date().getFullYear()} ${esc(s.site_name)}</p>
  </div>
</footer>
${wa ? `<a class="wa" href="https://wa.me/55${wa.replace(/^55/, '')}" rel="noopener noreferrer" aria-label="Falar pelo WhatsApp">WhatsApp</a>` : ''}
${scripts}
</body>
</html>`;
}

function parseServices(text) {
  return String(text)
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const i = l.indexOf('|');
      return i < 0 ? { t: l, d: '' } : { t: l.slice(0, i).trim(), d: l.slice(i + 1).trim() };
    });
}

async function home(env, s) {
  const { results: photos } = await env.DB.prepare(
    "SELECT id, key, alt, section FROM photos WHERE section IN ('principal','sobre','galeria') ORDER BY sort, id",
  ).all();
  const hero = photos.find((p) => p.section === 'principal');
  const about = photos.find((p) => p.section === 'sobre');
  const gallery = photos.filter((p) => p.section === 'galeria');
  const { results: posts } = await env.DB.prepare(
    'SELECT p.slug, p.title, p.excerpt, p.published_at, ph.key AS cover, ph.alt AS cover_alt ' +
      'FROM posts p LEFT JOIN photos ph ON ph.id = p.cover_photo_id ' +
      'WHERE p.published = 1 ORDER BY p.published_at DESC LIMIT 3',
  ).all();
  const services = parseServices(s.services);
  const contactLines = [
    s.address && `<li><strong>Endereço</strong>${esc(s.address)}${s.city ? ', ' + esc(s.city) : ''}</li>`,
    s.phone && `<li><strong>Telefone</strong><a href="tel:+55${digits(s.phone).replace(/^55/, '')}">${esc(s.phone)}</a></li>`,
    s.email && `<li><strong>E-mail</strong><a href="mailto:${esc(s.email)}">${esc(s.email)}</a></li>`,
    s.hours_text && `<li><strong>Horários</strong>${esc(s.hours_text)}</li>`,
    s.instagram && /^https?:\/\//.test(s.instagram) &&
      `<li><strong>Instagram</strong><a href="${esc(s.instagram)}" rel="noopener noreferrer">${esc(s.instagram.replace(/^https?:\/\/(www\.)?/, ''))}</a></li>`,
  ].filter(Boolean);

  const body = `
<section class="hero">
  <div class="wrap hero-grid">
    <div>
      <p class="eyebrow">${esc(s.specialty)}</p>
      <h1>${esc(s.hero_title)}</h1>
      <p class="lead">${esc(s.hero_subtitle)}</p>
      <a class="btn" href="#agendar">${esc(s.hero_cta)}</a>
    </div>
    ${hero ? `<img class="hero-img" src="${photoUrl(hero)}" alt="${esc(hero.alt)}" width="640" height="760" fetchpriority="high">` : ''}
  </div>
</section>

<section id="sobre" class="block">
  <div class="wrap about${about ? ' with-img' : ''}">
    ${about ? `<img src="${photoUrl(about)}" alt="${esc(about.alt)}" loading="lazy">` : ''}
    <div class="prose">
      <h2>${esc(s.about_title)}</h2>
      ${md(s.about_text)}
    </div>
  </div>
</section>

${
  services.length
    ? `<section id="atendimentos" class="block alt">
  <div class="wrap">
    <h2>${esc(s.services_title)}</h2>
    <div class="cards">
      ${services.map((x) => `<article class="card"><h3>${esc(x.t)}</h3>${x.d ? `<p>${esc(x.d)}</p>` : ''}</article>`).join('')}
    </div>
  </div>
</section>`
    : ''
}

${
  gallery.length
    ? `<section class="block">
  <div class="wrap">
    <h2>Galeria</h2>
    <div class="gallery">
      ${gallery.map((p) => `<img src="${photoUrl(p)}" alt="${esc(p.alt)}" loading="lazy">`).join('')}
    </div>
  </div>
</section>`
    : ''
}

${
  posts.length
    ? `<section class="block alt">
  <div class="wrap">
    <div class="row-head"><h2>Do blog</h2><a href="/blog">Ver todos</a></div>
    <div class="cards">${posts.map(postCard).join('')}</div>
  </div>
</section>`
    : ''
}

<section id="agendar" class="block">
  <div class="wrap narrow">
    <h2>Agende sua consulta</h2>
    <p class="muted">Escolha o dia e o horário. Você receberá a confirmação pelo telefone informado.</p>
    <form id="book" class="form" novalidate>
      <label>Data<input type="date" name="date" required></label>
      <div><span class="lbl">Horário</span><div id="slots" class="slots" aria-live="polite">Escolha uma data para ver os horários.</div></div>
      <input type="hidden" name="time">
      <label>Nome completo<input name="name" required maxlength="100" autocomplete="name"></label>
      <label>Telefone com DDD<input name="phone" required maxlength="20" inputmode="tel" autocomplete="tel"></label>
      <label>E-mail (opcional)<input type="email" name="email" maxlength="120" autocomplete="email"></label>
      <label>Motivo da consulta (opcional)<textarea name="reason" rows="3" maxlength="1000"></textarea></label>
      <input class="hp" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">
      <button class="btn" type="submit">Solicitar agendamento</button>
      <p id="book-msg" class="msg" role="status"></p>
    </form>
  </div>
</section>

<section id="contato" class="block alt">
  <div class="wrap two">
    <div>
      <h2>Contato</h2>
      ${contactLines.length ? `<ul class="info">${contactLines.join('')}</ul>` : '<p class="muted">Use o formulário ao lado.</p>'}
    </div>
    <form id="contact" class="form" novalidate>
      <label>Nome<input name="name" required maxlength="100" autocomplete="name"></label>
      <label>E-mail<input type="email" name="email" maxlength="120" autocomplete="email"></label>
      <label>Telefone<input name="phone" maxlength="20" inputmode="tel" autocomplete="tel"></label>
      <label>Mensagem<textarea name="body" rows="5" required maxlength="3000"></textarea></label>
      <input class="hp" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">
      <button class="btn" type="submit">Enviar mensagem</button>
      <p id="contact-msg" class="msg" role="status"></p>
    </form>
  </div>
</section>`;

  return htmlResponse(
    layout(s, { path: '/', body, scripts: '<script src="/site.js" defer></script>' }),
    200,
    { 'cache-control': 'public, max-age=60' },
  );
}

function postCard(p) {
  return `<article class="card post">
  ${p.cover ? `<a href="/blog/${esc(p.slug)}"><img src="/media/${esc(p.cover)}" alt="${esc(p.cover_alt || '')}" loading="lazy"></a>` : ''}
  <p class="muted small">${dateBR(p.published_at)}</p>
  <h3><a href="/blog/${esc(p.slug)}">${esc(p.title)}</a></h3>
  ${p.excerpt ? `<p>${esc(p.excerpt)}</p>` : ''}
</article>`;
}

async function blogList(env, s) {
  const { results } = await env.DB.prepare(
    'SELECT p.slug, p.title, p.excerpt, p.published_at, ph.key AS cover, ph.alt AS cover_alt ' +
      'FROM posts p LEFT JOIN photos ph ON ph.id = p.cover_photo_id ' +
      'WHERE p.published = 1 ORDER BY p.published_at DESC LIMIT 100',
  ).all();
  const body = `<section class="block"><div class="wrap">
  <h1>Blog</h1>
  ${results.length ? `<div class="cards">${results.map(postCard).join('')}</div>` : '<p class="muted">Ainda não há publicações.</p>'}
</div></section>`;
  return htmlResponse(layout(s, { title: 'Blog', path: '/blog', body }), 200, { 'cache-control': 'public, max-age=60' });
}

async function blogPost(env, s, slug) {
  const p = await env.DB.prepare(
    'SELECT p.*, ph.key AS cover, ph.alt AS cover_alt FROM posts p LEFT JOIN photos ph ON ph.id = p.cover_photo_id ' +
      'WHERE p.slug = ? AND p.published = 1',
  )
    .bind(slug)
    .first();
  if (!p) return notFound(s);
  const body = `<article class="block"><div class="wrap narrow prose">
  <p class="muted small"><a href="/blog">← Blog</a> · ${dateBR(p.published_at)}</p>
  <h1>${esc(p.title)}</h1>
  ${p.cover ? `<img class="cover" src="/media/${esc(p.cover)}" alt="${esc(p.cover_alt || '')}">` : ''}
  ${md(p.body)}
  <p><a class="btn" href="/#agendar">${esc(s.hero_cta)}</a></p>
</div></article>`;
  return htmlResponse(
    layout(s, { title: p.title, desc: p.excerpt || undefined, path: `/blog/${p.slug}`, body }),
    200,
    { 'cache-control': 'public, max-age=60' },
  );
}

function notFound(s) {
  const body = `<section class="block"><div class="wrap narrow"><h1>Página não encontrada</h1><p><a href="/">Voltar ao início</a></p></div></section>`;
  return htmlResponse(layout(s, { title: 'Não encontrada', path: '/', body }), 404);
}

export async function sitePage(request, env, url) {
  const p = url.pathname.replace(/\/+$/, '') || '/';
  if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Método não permitido', { status: 405 });

  if (p === '/robots.txt')
    return new Response(`User-agent: *\nDisallow: /admin/\nDisallow: /api/\nSitemap: ${url.origin}/sitemap.xml\n`, {
      headers: { 'content-type': 'text/plain; charset=utf-8' },
    });

  if (p === '/sitemap.xml') {
    const { results } = await env.DB.prepare('SELECT slug, updated_at FROM posts WHERE published = 1').all();
    const urls = [
      `<url><loc>${url.origin}/</loc></url>`,
      `<url><loc>${url.origin}/blog</loc></url>`,
      ...results.map(
        (r) => `<url><loc>${url.origin}/blog/${esc(r.slug)}</loc><lastmod>${new Date(r.updated_at).toISOString().slice(0, 10)}</lastmod></url>`,
      ),
    ];
    return new Response(
      `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.join('')}</urlset>`,
      { headers: { 'content-type': 'application/xml; charset=utf-8' } },
    );
  }

  const s = await getSettings(env.DB);
  if (p === '/') return home(env, s);
  if (p === '/blog') return blogList(env, s);
  const m = p.match(/^\/blog\/([a-z0-9-]+)$/);
  if (m) return blogPost(env, s, m[1]);
  return notFound(s);
}
