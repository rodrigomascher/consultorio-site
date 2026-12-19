// Agendamento e formulário de contato da página pública.
(() => {
  const post = async (url, data) => {
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(data),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || 'Não foi possível enviar. Tente novamente.');
    return j;
  };
  const say = (el, text, ok) => {
    el.textContent = text;
    el.className = 'msg ' + (ok ? 'ok' : 'err');
  };
  const values = (form) => Object.fromEntries(new FormData(form));

  // ---- Agendamento ----
  const book = document.getElementById('book');
  if (book) {
    const date = book.elements.date;
    const time = book.elements.time;
    const box = document.getElementById('slots');
    const msg = document.getElementById('book-msg');
    date.min = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });

    const loadSlots = async () => {
      time.value = '';
      if (!date.value) return;
      box.textContent = 'Carregando…';
      try {
        const r = await fetch('/api/slots?date=' + encodeURIComponent(date.value));
        const { slots } = await r.json();
        box.textContent = '';
        if (!slots.length) {
          box.textContent = 'Não há horários livres nessa data. Tente outro dia.';
          return;
        }
        for (const s of slots) {
          const b = document.createElement('button');
          b.type = 'button';
          b.textContent = s;
          b.addEventListener('click', () => {
            time.value = s;
            for (const x of box.children) x.classList.toggle('on', x === b);
          });
          box.append(b);
        }
      } catch {
        box.textContent = 'Não foi possível carregar os horários.';
      }
    };
    date.addEventListener('change', loadSlots);

    book.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!date.value || !time.value) return say(msg, 'Escolha a data e o horário.', false);
      const btn = book.querySelector('button[type=submit]');
      btn.disabled = true;
      try {
        await post('/api/book', values(book));
        say(msg, 'Pedido enviado! Entraremos em contato para confirmar o horário.', true);
        book.reset();
        box.textContent = 'Escolha uma data para ver os horários.';
      } catch (err) {
        say(msg, err.message, false);
        loadSlots();
      } finally {
        btn.disabled = false;
      }
    });
  }

  // ---- Contato ----
  const contact = document.getElementById('contact');
  if (contact) {
    const msg = document.getElementById('contact-msg');
    contact.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = contact.querySelector('button[type=submit]');
      btn.disabled = true;
      try {
        await post('/api/contact', values(contact));
        say(msg, 'Mensagem enviada. Obrigado!', true);
        contact.reset();
      } catch (err) {
        say(msg, err.message, false);
      } finally {
        btn.disabled = false;
      }
    });
  }
})();
