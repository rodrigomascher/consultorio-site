# Site do consultório + painel administrativo (Cloudflare)

Site público e painel sob medida, rodando 100% na Cloudflare:

- **Workers**: site e API
- **D1**: banco de dados (textos, fotos, blog, agenda, mensagens, login)

No painel (`/admin`) você edita **textos, fotos, blog, horários de atendimento**, acompanha os **agendamentos** e lê as mensagens do **formulário de contato**.

Os textos que vêm no projeto são apenas exemplos. Troque tudo pelo painel.

---

## Publicar em uma conta nova da Cloudflare

Você precisa do [Node.js 20+](https://nodejs.org) instalado. Abra o terminal na pasta do projeto.

1. **Criar a conta** em https://dash.cloudflare.com/sign-up e confirmar o e-mail.
2. **Instalar e entrar:**
   ```
   npm install
   npx wrangler login
   ```
3. **Criar o banco** e copiar o `database_id` que aparecer para dentro do `wrangler.toml`:
   ```
   npx wrangler d1 create consultorio-db
   ```
4. **Criar as tabelas:**
   ```
   npm run db:remote
   ```
5. **Definir o código de instalação** (um código longo e aleatório, só você deve saber; ele é usado uma única vez, para criar seu login):
   ```
   npx wrangler secret put SETUP_TOKEN
   ```
6. **Publicar:**
   ```
   npm run deploy
   ```
7. Abra `https://consultorio-site.SEU-USUARIO.workers.dev/admin/`, informe o código de instalação e crie seu e-mail e senha (mínimo 10 caracteres).

## Colocar no seu domínio

1. Adicione o domínio à Cloudflare (*Websites → Add a domain*) e troque os servidores de nomes (nameservers) no local onde o domínio foi registrado.
2. Em *Workers & Pages → consultorio-site → Settings → Domains & Routes → Add → Custom domain*, informe o domínio (por exemplo `www.seudominio.com.br`). O certificado HTTPS é automático.

Importante: só troque o domínio de lugar quando o novo site estiver pronto e com o conteúdo carregado. Enquanto isso, o site atual continua funcionando normalmente.

## Testar no computador antes de publicar

```
cp .dev.vars.example .dev.vars     # edite o SETUP_TOKEN
npm run db:local
npm run dev                        # abre em http://localhost:8787
```

## O que cada aba do painel faz

| Aba | Função |
|---|---|
| Agendamentos | Lista os pedidos, confirma, cancela (libera o horário) ou conclui |
| Mensagens | Mensagens do formulário de contato |
| Textos | Nome, título, "Sobre", atendimentos, endereço, telefone, WhatsApp etc. |
| Fotos | Envio e organização (principal, sobre, galeria, blog); cada foto é reduzida automaticamente |
| Blog | Criar, editar, publicar e despublicar posts |
| Horários | Dias e horários de atendimento, duração, intervalo, datas bloqueadas |
| Conta | Trocar senha |

## Segurança já incluída

- Senha com PBKDF2 (nunca guardada em texto) e sessão em cookie `HttpOnly`/`Secure`/`SameSite=Strict`
- Bloqueio após 8 tentativas de login erradas (15 minutos)
- Proteção contra CSRF, política de segurança de conteúdo (CSP) e todos os textos escapados (sem injeção de código)
- Upload de fotos conferindo o conteúdo real do arquivo (não só a extensão); fotos ficam no banco, sem precisar de cartão
- Formulários públicos com campo-isca anti-robô e limite por IP
- Dois agendamentos nunca ocupam o mesmo horário (garantido no banco)

## Observações

- **Aviso por e-mail** de novo agendamento/mensagem não está incluído; hoje você vê tudo no painel (as abas mostram um contador de itens novos). Dá para acrescentar depois.
- Os dados de pacientes (nome, telefone, motivo) são dados pessoais de saúde. Convém ter uma página de **política de privacidade** (LGPD) e aviso de consentimento no formulário; o texto deve ser revisado por quem cuida disso no consultório.
- Regras de publicidade médica (CFM) valem para os textos do site; confira antes de publicar.
