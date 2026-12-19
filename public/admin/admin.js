// Painel administrativo (sem dependências). Todo conteúdo é inserido como texto,
// nunca como HTML, para evitar injeção de código.
const app = document.getElementById('app');

function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'value') e.value = v;
    else if (v === true) e.setAttribute(k, '');
    else if (v !== false && v != null) e.setAttribute(k, v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(c));
  return e;
}

async function api(path, { method = 'GET', body } = {}) {
  const opts = { method, credentials: 'same-origin', headers: { 'x-requested-with': 'admin' } };
  if (body instanceof FormData) opts.body = body;
  else if (body !== undefined) {
    opts.headers['content-type'] = 'application/json';
    opts.body = JSON.stringify(body);
  }
  const r = await fetch('/api/admin' + path, opts);
  const d = await r.json().catch(() => ({}));
  if (r.status === 401 && path !== '/login') return start();
  if (!r.ok) throw new Error(d.error || 'Erro ' + r.status);
  return d;
}

function toast(text, err) {
  const t = h('div', { class: 'toast' + (err ? ' err' : ''), role: 'status' }, text);
  document.body.append(t);
  setTimeout(() => t.remove(), err ? 5000 : 2500);
}
const run = async (btn, fn) => {
  btn.disabled = true;
  try {
    await fn();
  } catch (e) {
    toast(e.message, true);
  } finally {
    btn.disabled = false;
  }
};
// Reduz a foto no navegador (máx. 1600 px no lado maior, JPEG) para caber no banco e carregar rápido.
// Em GIFs animados, só o primeiro quadro é mantido.
async function shrinkImage(file, maxBytes = 1200 * 1024) {
  let bmp;
  try {
    bmp = await createImageBitmap(file);
  } catch {
    throw new Error('Não foi possível ler essa imagem. Use JPG, PNG, WebP ou GIF.');
  }
  const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bmp.width * scale));
  canvas.height = Math.max(1, Math.round(bmp.height * scale));
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff'; // fundo branco para PNGs com transparência
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  for (const q of [0.85, 0.75, 0.65, 0.5]) {
    const blob = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', q));
    if (blob && blob.size <= maxBytes) return blob;
  }
  throw new Error('A foto continua muito pesada depois de reduzida. Tente outra.');
}
const fmtDate = (d) => d.split('-').reverse().join('/');
const fmtTs = (ts) => new Date(ts).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' });
const field = (label, input) => h('label', {}, label, input);

// ----------------------------------------------------------------- entrada
function loginView(needsSetup) {
  const err = h('p', { class: 'err-text', role: 'alert' });
  const email = h('input', { type: 'email', required: true, autocomplete: 'username' });
  const pass = h('input', { type: 'password', required: true, autocomplete: needsSetup ? 'new-password' : 'current-password', minlength: needsSetup ? 10 : null });
  const token = needsSetup ? h('input', { type: 'password', required: true, autocomplete: 'off' }) : null;
  const btn = h('button', { class: 'btn', type: 'submit' }, needsSetup ? 'Criar acesso' : 'Entrar');
  const form = h(
    'form',
    {
      class: 'grid',
      onsubmit: (e) => {
        e.preventDefault();
        err.textContent = '';
        run(btn, async () => {
          try {
            const body = { email: email.value, password: pass.value };
            if (needsSetup) body.token = token.value;
            await api(needsSetup ? '/setup' : '/login', { method: 'POST', body });
            start();
          } catch (e2) {
            err.textContent = e2.message;
          }
        });
      },
    },
    needsSetup && h('p', { class: 'muted' }, 'Primeiro acesso: crie o login do painel. Use o código de instalação (SETUP_TOKEN) definido no Cloudflare.'),
    needsSetup && field('Código de instalação', token),
    field('E-mail', email),
    field(needsSetup ? 'Senha (mínimo 10 caracteres)' : 'Senha', pass),
    err,
    btn,
  );
  app.replaceChildren(h('div', { class: 'login' }, h('h1', {}, 'Painel do site'), h('p', { class: 'muted' }, needsSetup ? 'Configuração inicial' : 'Acesso restrito'), form));
}

// ----------------------------------------------------------------- estrutura
const TABS = [
  ['agenda', 'Agendamentos'],
  ['mensagens', 'Mensagens'],
  ['textos', 'Textos'],
  ['fotos', 'Fotos'],
  ['blog', 'Blog'],
  ['horarios', 'Horários'],
  ['conta', 'Conta'],
];
let current = 'agenda';
let badges = {};

async function shell(email) {
  const main = h('main');
  const tabs = h('div', { class: 'tabs', role: 'tablist' });
  const draw = () => {
    tabs.replaceChildren(
      ...TABS.map(([id, label]) =>
        h(
          'button',
          { class: 'tab' + (id === current ? ' on' : ''), role: 'tab', onclick: () => { current = id; draw(); show(); } },
          label,
          badges[id] ? h('span', { class: 'badge' }, String(badges[id])) : null,
        ),
      ),
    );
  };
  const show = async () => {
    main.replaceChildren(h('p', { class: 'loading' }, 'Carregando…'));
    try {
      main.replaceChildren(await views[current]());
    } catch (e) {
      main.replaceChildren(h('p', { class: 'err-text' }, e.message));
    }
  };
  app.replaceChildren(
    h(
      'div',
      { class: 'top' },
      h('div', {}, h('strong', {}, 'Painel do site'), ' ', h('span', { class: 'muted small' }, email)),
      h('div', { class: 'actions' },
        h('a', { href: '/', target: '_blank', rel: 'noopener' }, 'Ver site'),
        h('button', { class: 'btn ghost', onclick: async () => { await api('/logout', { method: 'POST' }); start(); } }, 'Sair'),
      ),
    ),
    tabs,
    main,
  );
  draw();
  show();
  refreshBadges(draw);
}

async function refreshBadges(draw) {
  try {
    const [a, m] = await Promise.all([api('/appointments'), api('/messages')]);
    badges = {
      agenda: a.appointments.filter((x) => x.status === 'pendente').length,
      mensagens: m.messages.filter((x) => !x.is_read).length,
    };
    draw();
  } catch { /* não é crítico */ }
}

// ----------------------------------------------------------------- telas
const views = {
  // ---------- Agendamentos
  async agenda() {
    const { appointments } = await api('/appointments');
    const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
    let filter = 'abertos';
    const box = h('div');
    const draw = () => {
      let rows = appointments;
      if (filter === 'abertos') rows = rows.filter((x) => x.date >= today && ['pendente', 'confirmado'].includes(x.status)).reverse();
      else if (filter === 'pendente') rows = rows.filter((x) => x.status === 'pendente').reverse();
      box.replaceChildren(
        rows.length
          ? h('div', { class: 'tablewrap' }, h('table', {},
              h('thead', {}, h('tr', {}, ['Data', 'Hora', 'Paciente', 'Contato', 'Motivo', 'Status', ''].map((t) => h('th', {}, t)))),
              h('tbody', {}, rows.map((x) => h('tr', {},
                h('td', {}, fmtDate(x.date)),
                h('td', {}, x.time),
                h('td', {}, x.name),
                h('td', {}, h('a', { href: 'tel:' + x.phone.replace(/[^\d+]/g, '') }, x.phone), x.email ? h('div', { class: 'small' }, x.email) : null),
                h('td', {}, x.reason || '—'),
                h('td', {}, (() => {
                  const sel = h('select', { 'aria-label': 'Status' }, ['pendente', 'confirmado', 'cancelado', 'concluido'].map((s) => h('option', { value: s, selected: s === x.status }, s)));
                  sel.addEventListener('change', async () => {
                    try { await api('/appointments/' + x.id, { method: 'PUT', body: { status: sel.value } }); x.status = sel.value; toast('Status atualizado'); }
                    catch (e) { toast(e.message, true); sel.value = x.status; }
                  });
                  return sel;
                })()),
                h('td', {}, h('button', { class: 'btn danger', onclick: async (e) => {
                  if (!confirm('Excluir este agendamento? Para só liberar o horário, mude o status para "cancelado".')) return;
                  await run(e.target, async () => { await api('/appointments/' + x.id, { method: 'DELETE' }); appointments.splice(appointments.indexOf(x), 1); draw(); });
                } }, 'Excluir')),
              ))),
            ))
          : h('p', { class: 'muted' }, 'Nenhum agendamento nesta visualização.'),
      );
    };
    const sel = h('select', { onchange: (e) => { filter = e.target.value; draw(); } },
      h('option', { value: 'abertos' }, 'Próximos (pendentes e confirmados)'),
      h('option', { value: 'pendente' }, 'Só pendentes'),
      h('option', { value: 'todos' }, 'Todos'),
    );
    draw();
    return h('div', {}, h('div', { class: 'panel' }, h('h2', {}, 'Agendamentos'), field('Mostrar', sel)), box);
  },

  // ---------- Mensagens
  async mensagens() {
    const { messages } = await api('/messages');
    const list = h('div', { class: 'list' });
    const draw = () => {
      list.replaceChildren(...(messages.length ? messages.map((m) => h('div', { class: 'panel msgitem' + (m.is_read ? '' : ' unread') },
        h('strong', {}, m.name), ' ', h('span', { class: 'muted small' }, fmtTs(m.created_at)),
        h('div', { class: 'small' }, [m.email && h('a', { href: 'mailto:' + m.email }, m.email), m.phone && h('a', { href: 'tel:' + m.phone.replace(/[^\d+]/g, '') }, m.phone)].filter(Boolean).flatMap((x, i) => (i ? [' · ', x] : [x]))),
        h('p', {}, m.body),
        h('div', { class: 'actions' },
          h('button', { class: 'btn ghost', onclick: async (e) => run(e.target, async () => { await api('/messages/' + m.id, { method: 'PUT', body: { is_read: !m.is_read } }); m.is_read = m.is_read ? 0 : 1; draw(); }) }, m.is_read ? 'Marcar como não lida' : 'Marcar como lida'),
          h('button', { class: 'btn danger', onclick: async (e) => { if (!confirm('Excluir esta mensagem?')) return; await run(e.target, async () => { await api('/messages/' + m.id, { method: 'DELETE' }); messages.splice(messages.indexOf(m), 1); draw(); }); } }, 'Excluir'),
        ),
      )) : [h('p', { class: 'muted' }, 'Nenhuma mensagem recebida.')]));
    };
    draw();
    return h('div', {}, h('h2', {}, 'Mensagens do formulário de contato'), list);
  },

  // ---------- Textos e Horários (mesmo editor, grupos diferentes)
  textos: () => settingsView((g) => g !== 'Agenda', 'Textos do site'),
  horarios: () => settingsView((g) => g === 'Agenda', 'Horários de atendimento'),

  // ---------- Fotos
  async fotos() {
    const wrap = h('div');
    const load = async () => {
      const { photos } = await api('/photos');
      const labels = { principal: 'Principal (topo da página)', sobre: 'Sobre', galeria: 'Galeria', blog: 'Para posts do blog' };
      const file = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp,image/gif', required: true });
      const alt = h('input', { maxlength: 200, placeholder: 'Descreva a foto (acessibilidade e Google)' });
      const sec = h('select', {}, Object.entries(labels).map(([v, l]) => h('option', { value: v }, l)));
      const up = h('button', { class: 'btn', type: 'submit' }, 'Enviar foto');
      const form = h('form', { class: 'panel grid', onsubmit: (e) => {
        e.preventDefault();
        run(up, async () => {
          const fd = new FormData();
          const small = await shrinkImage(file.files[0]);
          fd.append('file', small, 'foto.jpg');
          fd.append('alt', alt.value);
          fd.append('section', sec.value);
          await api('/photos', { method: 'POST', body: fd });
          toast('Foto enviada');
          await load();
        });
      } },
        h('h2', {}, 'Enviar nova foto'),
        h('p', { class: 'muted small' }, 'JPG, PNG, WebP ou GIF. Cada foto é reduzida automaticamente (até 1600 px) para o site carregar rápido. Nas seções "Principal" e "Sobre" aparece a primeira foto da lista.'),
        h('div', { class: 'cols' }, field('Arquivo', file), field('Descrição', alt), field('Onde usar', sec)),
        h('div', {}, up),
      );
      wrap.replaceChildren(form, h('div', { class: 'panel' }, h('h2', {}, 'Fotos enviadas'),
        photos.length ? h('div', { class: 'photos' }, photos.map((p) => {
          const a = h('input', { value: p.alt, maxlength: 200, 'aria-label': 'Descrição' });
          const s = h('select', { 'aria-label': 'Seção' }, Object.entries(labels).map(([v, l]) => h('option', { value: v, selected: v === p.section }, l)));
          const o = h('input', { type: 'number', value: String(p.sort), 'aria-label': 'Ordem' });
          return h('div', { class: 'photo' },
            h('img', { src: '/media/' + p.key, alt: p.alt, loading: 'lazy' }),
            a, s, field('Ordem (menor aparece primeiro)', o),
            h('div', { class: 'actions' },
              h('button', { class: 'btn', onclick: (e) => run(e.target, async () => { await api('/photos/' + p.id, { method: 'PUT', body: { alt: a.value, section: s.value, sort: o.value } }); toast('Salvo'); }) }, 'Salvar'),
              h('button', { class: 'btn danger', onclick: (e) => { if (!confirm('Excluir esta foto? Ela sairá do site.')) return; run(e.target, async () => { await api('/photos/' + p.id, { method: 'DELETE' }); toast('Foto excluída'); await load(); }); } }, 'Excluir'),
            ),
          );
        })) : h('p', { class: 'muted' }, 'Nenhuma foto enviada ainda.'),
      ));
    };
    await load();
    return wrap;
  },

  // ---------- Blog
  async blog() {
    const wrap = h('div');
    const load = async (editing) => {
      const [{ posts }, { photos }] = await Promise.all([api('/posts'), api('/photos')]);
      const list = h('div', { class: 'panel' },
        h('div', { class: 'actions' }, h('h2', {}, 'Posts'), h('button', { class: 'btn', onclick: () => load({}) }, 'Novo post')),
        posts.length ? h('div', { class: 'list' }, posts.map((p) => h('div', { class: 'row' },
          h('div', {}, h('strong', {}, p.title), ' ', h('span', { class: 'pill' + (p.published ? '' : ' draft') }, p.published ? 'publicado' : 'rascunho'),
            h('div', { class: 'muted small' }, 'Atualizado em ' + fmtTs(p.updated_at))),
          h('div', { class: 'actions' }, p.published ? h('a', { href: '/blog/' + p.slug, target: '_blank', rel: 'noopener' }, 'Ver') : null,
            h('button', { class: 'btn ghost', onclick: () => load(p) }, 'Editar')),
        ))) : h('p', { class: 'muted' }, 'Nenhum post ainda.'),
      );
      let editor = null;
      if (editing) {
        const title = h('input', { value: editing.title || '', maxlength: 160, required: true });
        const excerpt = h('textarea', { rows: 2, maxlength: 300 }, editing.excerpt || '');
        const body = h('textarea', { rows: 16 }, editing.body || '');
        const cover = h('select', {}, h('option', { value: '' }, 'Sem capa'),
          photos.map((p) => h('option', { value: String(p.id), selected: p.id === editing.cover_photo_id }, `${p.alt || 'Sem descrição'} (${p.section})`)));
        const pub = h('input', { type: 'checkbox', checked: !!editing.published });
        const save = h('button', { class: 'btn', type: 'submit' }, 'Salvar');
        editor = h('form', { class: 'panel grid', onsubmit: (e) => {
          e.preventDefault();
          run(save, async () => {
            const payload = { title: title.value, excerpt: excerpt.value, body: body.value, cover_photo_id: cover.value || null, published: pub.checked };
            await api(editing.id ? '/posts/' + editing.id : '/posts', { method: editing.id ? 'PUT' : 'POST', body: payload });
            toast('Post salvo');
            await load(null);
          });
        } },
          h('h2', {}, editing.id ? 'Editar post' : 'Novo post'),
          field('Título', title), field('Resumo (aparece na lista e no Google)', excerpt),
          field('Texto', body),
          h('p', { class: 'muted small' }, 'Formatação: linha em branco separa parágrafos · **negrito** · *itálico* · # Título · ## Subtítulo · - item de lista · [texto do link](https://endereço)'),
          field('Imagem de capa (envie antes na aba Fotos, seção "Para posts do blog")', cover),
          h('label', { class: 'check' }, pub, 'Publicado (visível no site)'),
          h('div', { class: 'actions' }, save,
            h('button', { class: 'btn ghost', type: 'button', onclick: () => load(null) }, 'Cancelar'),
            editing.id ? h('button', { class: 'btn danger', type: 'button', onclick: (e) => { if (!confirm('Excluir este post definitivamente?')) return; run(e.target, async () => { await api('/posts/' + editing.id, { method: 'DELETE' }); toast('Post excluído'); await load(null); }); } }, 'Excluir') : null),
        );
      }
      wrap.replaceChildren(editor || list);
      if (editor) window.scrollTo(0, 0);
    };
    await load(null);
    return wrap;
  },

  // ---------- Conta
  async conta() {
    const cur = h('input', { type: 'password', required: true, autocomplete: 'current-password' });
    const next = h('input', { type: 'password', required: true, minlength: 10, autocomplete: 'new-password' });
    const btn = h('button', { class: 'btn', type: 'submit' }, 'Trocar senha');
    return h('form', { class: 'panel grid', onsubmit: (e) => {
      e.preventDefault();
      run(btn, async () => {
        await api('/password', { method: 'POST', body: { current: cur.value, next: next.value } });
        cur.value = next.value = '';
        toast('Senha alterada. Outros acessos foram encerrados.');
      });
    } }, h('h2', {}, 'Trocar senha'), field('Senha atual', cur), field('Nova senha (mínimo 10 caracteres)', next), h('div', {}, btn));
  },
};

async function settingsView(includeGroup, title) {
  const { groups, values } = await api('/settings');
  const inputs = {};
  const save = h('button', { class: 'btn', type: 'submit' }, 'Salvar alterações');
  const panels = groups.filter((g) => includeGroup(g.group)).map((g) =>
    h('div', { class: 'panel grid' }, h('h2', {}, g.group),
      g.fields.map((f) => {
        const el = f.type === 'textarea' ? h('textarea', { rows: f.rows || 4 }, values[f.key]) : h('input', { value: values[f.key], maxlength: 10000 });
        inputs[f.key] = el;
        return field(f.label, el);
      })),
  );
  return h('form', { onsubmit: (e) => {
    e.preventDefault();
    run(save, async () => {
      await api('/settings', { method: 'PUT', body: Object.fromEntries(Object.entries(inputs).map(([k, el]) => [k, el.value])) });
      toast('Alterações salvas. O site já está atualizado.');
    });
  } }, h('h1', {}, title), h('p', { class: 'muted' }, 'As mudanças aparecem no site em até 1 minuto.'), panels, h('div', { class: 'actions' }, save));
}

// ----------------------------------------------------------------- início
async function start() {
  try {
    const st = await api('/state');
    if (!st || st.loggedIn === undefined) return;
    if (st.loggedIn) return shell(st.email);
    loginView(st.needsSetup);
  } catch (e) {
    app.replaceChildren(h('p', { class: 'err-text loading' }, e.message));
  }
}
start();
