import {interfaceStyles} from '../../content/interface.mjs';
import {withMobileInputStyles} from './mobile-input-styles.mjs';
import {hubPage, dashboardPage, toolsNav} from './internal-ui.mjs';
import {purchaseHistoryApi} from './purchase-history.mjs';
export {PurchaseHistory} from './purchase-history.mjs';
import {scannerApi} from './scanner-api.mjs';
import {scannerPage} from './scanner-page.mjs';
export {ScannerReferences} from './scanner-store.mjs';
import {salesData} from './sales-api.mjs';
import {fleetResponse} from './fleet-api.mjs';
import {salesManualSyncApi,salesManualSyncEnabled} from './sales-manual-sync.mjs';
import {prospectingApi} from './prospecting-api.mjs';
import {prospectingPage} from './prospecting-page.mjs';
import {visitPlannerApi} from './visit-planner-api.mjs';
import {visitPlannerPage} from './visit-planner-page.mjs';
import {supabaseStockData} from './stock-data.mjs';
import {dispatchInventory,dispatchPage} from './dispatch-tv.mjs';
import {tvPage} from './sales-tv.mjs';
import {connectionStatus,startMeliAuthorization,finishMeliAuthorization} from './meli-oauth.mjs';
import {meliConnectionPage} from './meli-ui.mjs';
import {authenticateUser,allowedUser,supabaseOrigin,acceptInvitation,requestPasswordRecovery} from './supabase-server.mjs';
import {invitationPage} from './invitation.mjs';
import {selectedKitPhotos} from './kit-photos.mjs';
import {importForm,importSalesOnce} from './sales-import-once.mjs';
export {MercadoLivreConnection} from './meli-oauth.mjs';
export {SupabaseSession} from './supabase-session.mjs';
import {storeSupabaseSession, checkSupabaseSession, getSupabaseToken, deleteSupabaseSession, REMEMBER_SESSION_SECONDS} from './supabase-session.mjs';
const COOKIE = '__Host-rochapro_session';
const SESSION_SECONDS = 8 * 60 * 60;
const encoder = new TextEncoder();
const publicSite = 'https://rochaproauto.com.br';
const brandFiles = new Map([
  ['/brand/logo-horizontal-claro.svg', 'image/svg+xml'],
  ['/brand/logo-horizontal-escuro.svg', 'image/svg+xml'],
  ['/brand/logo-monocromatico-claro.svg', 'image/svg+xml'],
  ['/brand/favicon.svg', 'image/svg+xml'],
  ['/brand/pwa-192.png', 'image/png'],
  ['/brand/pwa-512.png', 'image/png'],
  ['/apple-touch-icon.png', 'image/png'],
]);
const appHead = '<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png"><link rel="icon" type="image/svg+xml" href="/brand/favicon.svg"><link rel="manifest" href="/manifest.webmanifest"><meta name="theme-color" content="#111111"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="RochaPro"><meta name="apple-mobile-web-app-status-bar-style" content="default">';
const centeredLayout = `
  body, input, select, textarea, button, .original, .preview { text-align: center; }
  select { text-align-last: center; padding-inline: 32px; }
  .head-shell { flex-direction: column; align-items: center; justify-content: center; gap: 16px; }
  .head-copy { text-align: center; }
  .head-brand img, .brand { display: block; margin-inline: auto; }
  .box img { margin-inline: auto !important; }
  .bar { max-width: 820px; margin-inline: auto; justify-content: center; }
  .bar .field { min-width: 0; flex: 1 1 220px; }
  .layout { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .actions, .row-actions { justify-content: center; align-items: center; flex-wrap: wrap; }
  .actions h2 { width: 100%; margin-bottom: 0; }
  .photos { flex-wrap: wrap; justify-content: center; }
  .list { padding-left: 0; list-style-position: inside; }
  .order-row { grid-template-columns: repeat(3, minmax(0, 1fr)); justify-items: center; }
  .order-row input { max-width: 110px; }
  .order-row .remove { justify-self: center; }
  @media (max-width: 850px) { .layout { grid-template-columns: 1fr; } }
  @media (max-width: 620px) {
    .bar { flex-direction: column; align-items: center; }
    .bar .field { flex: none; width: 100%; max-width: 100% !important; }
    .bar > button { align-self: center; }
  }
  @media (max-width: 480px) {
    .order-row { grid-template-columns: 1fr; }
    .order-row .remove { grid-column: auto; }
    .candidate-fields { grid-template-columns: 1fr; }
    .candidate-fields .field:first-child { grid-column: auto; }
  }
`;
const appManifest = {
  id: '/', name: 'RochaPro · Área interna', short_name: 'RochaPro',
  lang: 'pt-BR', start_url: '/', scope: '/', display: 'standalone',
  background_color: '#f3f3f3', theme_color: '#111111',
  icons: [
    { src: '/brand/pwa-192.png', sizes: '192x192', type: 'image/png' },
    { src: '/brand/pwa-512.png', sizes: '512x512', type: 'image/png' },
  ],
};

function headers(contentType = 'text/html; charset=utf-8', nonce) {
  const policy = [
    "default-src 'none'",
    `script-src ${nonce ? `'nonce-${nonce}'` : "'none'"}`,
    "style-src 'unsafe-inline'",
    "manifest-src 'self'",
    "connect-src 'self'",
    `img-src 'self' ${publicSite} data:`,
    "form-action 'self'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
  ].join('; ');
  return {
    'Content-Type': contentType,
    'Cache-Control': 'private, no-store',
    'Content-Security-Policy': policy,
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'same-origin',
    'X-Frame-Options': 'DENY',
  };
}

function page(title, body, status = 200, nonce) {
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} · RochaPro</title><style>body{font:16px/1.5 system-ui,sans-serif;background:#f3f3f3;color:#171717;margin:0;padding:32px 16px}.box{max-width:380px;margin:10vh auto;background:#fff;border-radius:12px;padding:28px;box-shadow:0 5px 20px #0002}h1{font-size:1.5rem;margin:0 0 12px}label{display:block;font-weight:700;margin:20px 0 6px}input{font:inherit;width:100%;box-sizing:border-box;padding:12px;border:1px solid #888;border-radius:7px}button{font:700 1rem system-ui;background:#d00;color:#fff;border:0;border-radius:7px;padding:12px 18px;margin-top:18px;cursor:pointer}.error{color:#a00}a{color:#a00}</style></head><body class="internal-site"><main class="box">${body}</main></body></html>`;
  return new Response(html.replace('</head>', `${appHead}<style>${centeredLayout}${interfaceStyles}</style></head>`), { status, headers: headers('text/html; charset=utf-8', nonce) });
}

function loginPage(error = false, realLogin = false, remember = false) {
  const nonce = base64url(crypto.getRandomValues(new Uint8Array(16)));
  const message = realLogin ? 'Não foi possível entrar. Confira suas credenciais ou tente novamente.' : 'Senha inválida. Tente novamente.';
  return page('Área interna', `<style>
    .password-field{display:flex;align-items:stretch;gap:8px}
    .password-field input{flex:1;min-width:0}
    .password-field button{flex:none;margin:0;padding:10px;background:#eee;color:#333;font-size:.875rem;min-height:44px}
    .remember-option{display:flex;align-items:center;justify-content:center;gap:10px;min-height:44px;cursor:pointer;font-weight:500;margin:16px 0 0}
    .remember-option input{width:20px;height:20px;margin:0;accent-color:#d00;flex:none}
    .remember-note{font-size:.8125rem;color:#555;margin:0 0 4px}
    .login-submit{width:100%}
    :is(.password-field button,.remember-option input,.login-submit):focus-visible{outline:3px solid #171717;outline-offset:3px}
  </style><img src="/brand/logo-horizontal-escuro.svg" width="246" height="62" alt="RochaPro Auto Peças" style="display:block;max-width:100%;height:auto;margin:0 0 24px"><h1>Área interna</h1><p>${realLogin ? 'Entre com seu e-mail e senha individuais.' : 'Entre com a senha de administrador ou da equipe.'}</p>${error ? `<p class="error" role="alert">${message}</p>` : ''}<form method="post" action="/login">
    ${realLogin ? '<label for="email">E-mail</label><input id="email" name="email" type="email" autocomplete="username" required autofocus maxlength="254">' : ''}
    <label for="password">Senha</label><div class="password-field"><input id="password" name="password" type="password" autocomplete="current-password" required ${realLogin ? '' : 'inputmode="numeric" autofocus'} maxlength="128"><button id="toggle-password" type="button" aria-controls="password" aria-pressed="false" hidden>Mostrar senha</button></div>
    <label class="remember-option" for="remember"><input id="remember" name="remember" type="checkbox" value="1" aria-describedby="remember-note"${remember ? ' checked' : ''}>Manter conectado</label><p id="remember-note" class="remember-note">Por até 30 dias neste dispositivo.</p>
    <button class="login-submit" type="submit">Entrar</button></form>${realLogin ? '<a class="password-help" href="/nao-sei-a-senha" style="display:block;margin-top:16px;padding:12px 18px;border:1px solid #ccc;border-radius:12px;background:#f3f3f3;color:#333;font-weight:700;text-decoration:none">Não sei a senha</a>' : ''}
    <script nonce="${nonce}">
      const password = document.getElementById('password');
      const toggle = document.getElementById('toggle-password');
      toggle.hidden = false;
      toggle.addEventListener('click', () => {
        const visible = password.type === 'password';
        password.type = visible ? 'text' : 'password';
        toggle.textContent = visible ? 'Ocultar senha' : 'Mostrar senha';
        toggle.setAttribute('aria-pressed', String(visible));
      });
      document.querySelector('form').addEventListener('submit', () => {
        password.type = 'password';
        toggle.textContent = 'Mostrar senha';
        toggle.setAttribute('aria-pressed', 'false');
      });
    </script>`, 200, nonce);
}

function recoveryRequestPage(state = '', status = 200) {
  const messages = {
    sent: '<p role="status">Se este e-mail tiver uma conta, você receberá um link para definir uma nova senha. Confira também a caixa de spam.</p>',
    invalid: '<p class="error" role="alert">Informe um e-mail válido.</p>',
    unavailable: '<p class="error" role="alert">Não foi possível solicitar o link agora. Tente novamente em alguns minutos. Se o problema continuar, fale com o administrador.</p>',
    limited: '<p class="error" role="alert">Aguarde um minuto antes de solicitar outro link.</p>',
  };
  return page('Recuperar acesso', `<img src="/brand/logo-horizontal-escuro.svg" width="246" height="62" alt="RochaPro Auto Peças" style="display:block;max-width:100%;height:auto;margin:0 0 24px"><h1>Não sei a senha</h1>${messages[state] || '<p>Informe o e-mail do seu acesso para receber um link e definir uma nova senha.</p>'}${state === 'sent' ? '' : '<form method="post" action="/nao-sei-a-senha"><label for="email">E-mail</label><input id="email" name="email" type="email" autocomplete="username" required autofocus maxlength="254"><button type="submit">Enviar link por e-mail</button></form>'}<p><a href="/login">Voltar ao login</a></p>`, status);
}

function base64url(bytes) {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function unbase64url(value) {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')), c => c.charCodeAt(0));
}

function equalBytes(left, right) {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index++) difference |= left[index] ^ right[index];
  return difference === 0;
}

async function digest(value) {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value)));
}

async function passwordRole(value, env) {
  const [entered, admin, staff] = await Promise.all([
    digest(value), digest(env.ADMIN_PASSWORD), digest(env.STAFF_PASSWORD),
  ]);
  const isAdmin = equalBytes(entered, admin);
  const isStaff = equalBytes(entered, staff);
  return isAdmin ? 'admin' : isStaff ? 'staff' : null;
}

async function signingKey(secret) {
  return crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

async function createSession(identity, secret, expires) {
  const payload = base64url(encoder.encode(JSON.stringify({ ...(typeof identity==='string'?{role:identity}:identity), expires, nonce: base64url(crypto.getRandomValues(new Uint8Array(16))) })));
  const signature = base64url(new Uint8Array(await crypto.subtle.sign('HMAC', await signingKey(secret), encoder.encode(payload))));
  return `${payload}.${signature}`;
}

async function readSession(request, secret, env) {
  const raw = request.headers.get('Cookie')?.match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`))?.[1];
  if (!raw || raw.length > 1024) return null;
  const pieces = raw.split('.');
  if (pieces.length !== 2) return null;
  try {
    const signature = unbase64url(pieces[1]);
    const valid = await crypto.subtle.verify('HMAC', await signingKey(secret), signature, encoder.encode(pieces[0]));
    if (!valid) return null;
    const payload = JSON.parse(new TextDecoder().decode(unbase64url(pieces[0])));
    if (!['admin', 'staff'].includes(payload.role) || !Number.isSafeInteger(payload.expires) || payload.expires <= Date.now()) return null;
    if(env.AUTH_PROVIDER==='supabase') {
      if(payload.provider!=='supabase' || payload.project!==supabaseOrigin(env))return null;
      const role=allowedUser(env,payload.sub);
      if (!role || (env.AUTH_SESSION_STORE==='durable' && !/^[A-Za-z0-9_-]{43}$/.test(payload.sid||''))) return null;
      if (env.AUTH_SESSION_STORE==='durable' && !(await checkSupabaseSession(env,payload.sid,payload.sub))) return null;
      return {role, sid:payload.sid, sub:payload.sub};
    }
    if(payload.provider)return null;
    return {role:payload.role};
  } catch {
    return null;
  }
}

function redirect(path, cookie) {
  const response = new Response(null, { status: 303, headers: { ...headers(), Location: path } });
  if (cookie) response.headers.set('Set-Cookie', cookie);
  return response;
}

function sameOrigin(request) {
  const origin = request.headers.get('Origin');
  const site = request.headers.get('Sec-Fetch-Site');
  if (site && site !== 'same-origin') return false;
  // Pages opened before the policy fix can still submit Origin: null.
  // Accept these only when browser-controlled metadata proves same-origin.
  if (origin === 'null') return site === 'same-origin';
  return !origin || origin === new URL(request.url).origin;
}

async function privatePage(env, tool = 'consulta', prospecting = false) {
  const pages = { consulta: 'expedicao.html', pedido: 'pedido-compra.html', custos: 'custos.html' };
  const object = await env.PRIVATE_ASSETS.fetch(new Request(`https://assets.internal/${pages[tool]}`));
  if (!object.ok) return page('Dados indisponíveis', '<h1>Dados ainda não enviados</h1><p>A consulta será liberada após importar a planilha de kits.</p>', 503);
  const nonce = base64url(crypto.getRandomValues(new Uint8Array(16)));
  const html = (await object.text())
    .replace(/<link[^>]*href="[^"]*interface\.css[^"]*"[^>]*>/g,'')
    .replace('<body>','<body class="internal-site">')
    .replace('<title>Expedição local · RochaPro</title>', '<title>Consulta · RochaPro</title>')
    .replace('<h1>Separar kit</h1>', '<h1>Consulta</h1>')
    .replace('ÁREA INTERNA · USO LOCAL', 'ÁREA INTERNA')
    .replace(/<p class="local-note">[\s\S]*?<\/p>/, '')
    .replace('Arquivo local de uso interno.', 'Consulta interna protegida por senha.')
    .replaceAll('../private/fotos/', '/fotos/')
    .replaceAll('private/fotos/', 'fotos/')
    .replaceAll('../assets/identidade-visual/01-marca/', '/brand/')
    .replaceAll('../assets/', `${publicSite}/assets/`)
    .replaceAll('../index.html', `${publicSite}/`)
    .replace('<script>', `<script nonce="${nonce}">`)
    .replace('</head>', `${appHead}<style>${centeredLayout}${interfaceStyles}.tools-nav{max-width:1080px;margin:20px auto 0;padding:0 20px;display:flex;justify-content:center;gap:10px;flex-wrap:wrap}.tools-nav a{display:inline-block;padding:11px 18px;border-radius:8px;color:#222;background:#e6e6e6;text-decoration:none;font-weight:700}.tools-nav a[aria-current="page"]{background:#e10606;color:white}.tools-nav a:focus{outline:3px solid #e10606;outline-offset:2px}@media print{.tools-nav{display:none}}</style></head>`)
    .replace('</header>', `</header>${toolsNav(tool,{prospecting})}`);
  const result=tool==='pedido'?html.replace('</body>',`<script nonce="${nonce}" src="/pedido-de-compra/historico.mjs" defer></script></body>`):html;
  return new Response(result, { headers: headers('text/html; charset=utf-8', nonce) });
}

async function privatePhoto(env, path) {
  const match = path.match(/^\/fotos\/([a-z0-9][a-z0-9._-]*\.webp)$/i);
  if (!match) return new Response('Não encontrado', { status: 404, headers: headers('text/plain; charset=utf-8') });
  const object = await env.PRIVATE_ASSETS.fetch(new Request(`https://assets.internal/fotos/${match[1]}`));
  if (!object.ok) return new Response('Não encontrado', { status: 404, headers: headers('text/plain; charset=utf-8') });
  return new Response(object.body, { headers: headers('image/webp') });
}

const internalWorker = {
  async fetch(request, env) {
    const realLogin=env.AUTH_PROVIDER==='supabase';
    const authConfigured=realLogin?env.SUPABASE_URL&&env.SUPABASE_API_KEY&&env.AUTH_USERS_JSON:!env.AUTH_PROVIDER&&env.ADMIN_PASSWORD&&env.STAFF_PASSWORD&&env.ADMIN_PASSWORD!==env.STAFF_PASSWORD;
    if (!authConfigured || !env.SESSION_SECRET || env.SESSION_SECRET.length < 32 || !env.PRIVATE_ASSETS || !env.LOGIN_LIMITER) {
      return new Response('Configuração incompleta', { status: 503, headers: headers('text/plain; charset=utf-8') });
    }
    const url = new URL(request.url);
    if (url.pathname === '/mercado-livre/callback' && request.method === 'GET') {
      const nonce = base64url(crypto.getRandomValues(new Uint8Array(16)));
      return finishMeliAuthorization(request,env,headers('text/html; charset=utf-8',nonce),nonce);
    }
    // Only public brand assets are exposed before login, including iOS icon discovery.
    if (brandFiles.has(url.pathname) || url.pathname === '/manifest.webmanifest') {
      if (!['GET', 'HEAD'].includes(request.method)) return new Response('Método não permitido', { status: 405, headers: headers('text/plain; charset=utf-8') });
      if (url.pathname === '/manifest.webmanifest') {
        return new Response(request.method === 'HEAD' ? null : JSON.stringify(appManifest), { headers: { ...headers('application/manifest+json; charset=utf-8'), 'Cache-Control': 'public, max-age=3600' } });
      }
      const asset = await env.PRIVATE_ASSETS.fetch(new Request(`https://assets.internal${url.pathname}`));
      if (!asset.ok) return new Response('Não encontrado', { status: 404, headers: headers('text/plain; charset=utf-8') });
      return new Response(request.method === 'HEAD' ? null : asset.body, { headers: { ...headers(brandFiles.get(url.pathname)), 'Cache-Control': 'public, max-age=3600' } });
    }
    if (url.pathname === '/nao-sei-a-senha' && realLogin) {
      if (request.method === 'GET') return recoveryRequestPage(url.searchParams.get('enviado') === '1' ? 'sent' : '');
      if (request.method !== 'POST') return new Response(null,{status:405,headers:{...headers(),Allow:'GET, POST'}});
      if (request.headers.get('Origin') !== url.origin || !sameOrigin(request)) return new Response(null,{status:403,headers:headers()});
      const {success} = await env.LOGIN_LIMITER.limit({key:request.headers.get('CF-Connecting-IP') || 'unknown'});
      if (!success) return recoveryRequestPage('limited',429);
      if (!request.headers.get('Content-Type')?.toLowerCase().startsWith('application/x-www-form-urlencoded') || Number(request.headers.get('Content-Length')) > 2048) return recoveryRequestPage('invalid',400);
      const body = await request.text();
      if (body.length > 2048) return recoveryRequestPage('invalid',400);
      const email = new URLSearchParams(body).get('email')?.trim() || '';
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return recoveryRequestPage('invalid',400);
      const result = await requestPasswordRecovery(env,email,url.origin);
      if (result === 'limited') return recoveryRequestPage('limited',429);
      if (result !== 'sent') return recoveryRequestPage('unavailable',503);
      return redirect('/nao-sei-a-senha?enviado=1');
    }
    if (['/convite','/recuperar-senha'].includes(url.pathname) && realLogin) {
      const recovery = url.pathname === '/recuperar-senha';
      const responseHeaders = headers('text/html; charset=utf-8');
      responseHeaders['Referrer-Policy'] = 'same-origin';
      if (request.method === 'GET') {
        const nonce = base64url(crypto.getRandomValues(new Uint8Array(16)));
        return new Response(invitationPage(nonce,recovery), {headers:{...headers('text/html; charset=utf-8',nonce),'Referrer-Policy':'same-origin'}});
      }
      if (request.method !== 'POST') return new Response(null,{status:405,headers:responseHeaders});
      if (request.headers.get('Origin') !== url.origin || !sameOrigin(request)) return new Response(null,{status:403,headers:responseHeaders});
      const {success} = await env.LOGIN_LIMITER.limit({key:request.headers.get('CF-Connecting-IP') || 'unknown'});
      if (!success) return new Response(null,{status:429,headers:responseHeaders});
      if (!request.headers.get('Content-Type')?.toLowerCase().startsWith('application/json') || Number(request.headers.get('Content-Length')) > 2048) return new Response(null,{status:400,headers:responseHeaders});
      const body = await request.text();
      if (body.length > 2048) return new Response(null,{status:400,headers:responseHeaders});
      let data; try { data = JSON.parse(body); } catch { return new Response(null,{status:400,headers:responseHeaders}); }
      if (!data || typeof data.token_hash !== 'string' || typeof data.password !== 'string') return new Response(null,{status:400,headers:responseHeaders});
      const ok = await acceptInvitation(env,data.token_hash,data.password,fetch,recovery?'recovery':'invite');
      return new Response(null,{status:ok ? 204 : 400,headers:responseHeaders});
    }
    if (url.pathname === '/login' && request.method === 'GET') return loginPage(false,realLogin);
    if (url.pathname === '/login' && request.method === 'POST') {
      if (!sameOrigin(request)) return new Response('Origem inválida', { status: 403, headers: headers('text/plain; charset=utf-8') });
      const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
      const { success } = await env.LOGIN_LIMITER.limit({ key: ip });
      if (!success) return page('Aguarde', '<h1>Muitas tentativas</h1><p>Aguarde um minuto e tente novamente.</p>', 429);
      if (!request.headers.get('Content-Type')?.startsWith('application/x-www-form-urlencoded')) return loginPage(true,realLogin);
      if (Number(request.headers.get('Content-Length')) > 2048) return loginPage(true,realLogin);
      const body = await request.text();
      if (body.length > 2048) return loginPage(true,realLogin);
      const form = new URLSearchParams(body);
      const remember = form.get('remember') === '1';
      const password = form.get('password') || '';
      if (!password || password.length > 128) return loginPage(true,realLogin,remember);
      const email=form.get('email')?.trim()||'';
      if(realLogin && (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254))return loginPage(true,true,remember);
      const role = realLogin?await authenticateUser(env,email,password):await passwordRole(password, env);
      if (!role) return loginPage(true,realLogin,remember);
      const sessionSeconds = remember ? REMEMBER_SESSION_SECONDS : SESSION_SECONDS;
      const expires = Date.now() + sessionSeconds * 1000;
      if (realLogin && env.AUTH_SESSION_STORE==='durable') {
        if (!env.SUPABASE_SESSIONS || !/^[a-f0-9]{64}$/.test(env.SUPABASE_WORKER_KEY||'')) return loginPage(true,true,remember);
        const sid=base64url(crypto.getRandomValues(new Uint8Array(32)));
        try { await storeSupabaseSession(env,sid,role.sub,role.upstream,expires); } catch { return loginPage(true,true,remember); }
        delete role.upstream;
        role.sid=sid;
      }
      const token = await createSession(role, env.SESSION_SECRET, expires);
      return redirect('/', `${COOKIE}=${token}; HttpOnly; Secure; SameSite=Strict; Path=/${remember ? `; Max-Age=${sessionSeconds}` : ''}`);
    }
    const identity = await readSession(request, env.SESSION_SECRET,env);
    const role = identity?.role || null;
    const prospecting = Boolean(identity?.sub && realLogin && env.AUTH_SESSION_STORE==='durable');
    if (url.pathname==='/api/vendas/sincronizacao') return salesManualSyncApi(request,env,identity,headers,sameOrigin);
    if (url.pathname==='/api/prospeccao/visitas') return visitPlannerApi(request,env,identity,headers,sameOrigin);
    if (url.pathname==='/api/prospeccao' || url.pathname.startsWith('/api/prospeccao/')) return prospectingApi(request,env,identity,headers,sameOrigin);
    if (url.pathname==='/api/compras/pedidos') return purchaseHistoryApi(request,env,identity,headers,sameOrigin);
    if (url.pathname.startsWith('/api/scanner/')) return scannerApi(request,env,identity,headers,sameOrigin);
    if (url.pathname === '/admin/importacao') {
      if (env.ONE_TIME_SALES_IMPORT!=='enabled' || env.AUTH_PROVIDER!=='supabase' || env.AUTH_SESSION_STORE!=='durable') return new Response('Não encontrado',{status:404,headers:headers('text/plain; charset=utf-8')});
      if (!role) return redirect('/login');
      if (role!=='admin') return new Response('Acesso não permitido',{status:403,headers:headers('text/plain; charset=utf-8')});
      if (request.method==='GET') return page('Importação única',importForm);
      if (request.method!=='POST') return new Response('Método não permitido',{status:405,headers:{...headers('text/plain; charset=utf-8'),Allow:'GET, POST'}});
      if (!sameOrigin(request) || (!request.headers.get('Origin') && request.headers.get('Sec-Fetch-Site')!=='same-origin')) return new Response('Origem inválida',{status:403,headers:headers('text/plain; charset=utf-8')});
      try {
        const token=await getSupabaseToken(env,identity.sid,identity.sub);
        const result=await importSalesOnce(request,env,token);
        const message=result.replayed?'Este lote já havia sido importado.':`Registros aplicados: ${result.applied}.`;
        return page('Importação concluída',`<h1>Importação concluída</h1><p>${message}</p>`);
      } catch {return page('Importação indisponível','<h1>Importação não concluída</h1><p>Confira o arquivo e tente novamente.</p>',400);}
    }
    if (['/api/vendas','/api/vendas/frota','/api/expedicao/estoque'].includes(url.pathname)) {
      const dispatch=url.pathname==='/api/expedicao/estoque';
      const fleet=url.pathname==='/api/vendas/frota';
      const jsonHeaders = headers('application/json; charset=utf-8');
      if (!role) return new Response(JSON.stringify({error:'Sessão expirada. Entre novamente.'}), {status:401,headers:jsonHeaders});
      if (request.method !== 'GET') return new Response(JSON.stringify({error:'Método não permitido.'}), {status:405,headers:{...jsonHeaders,Allow:'GET'}});
      let salesEnv=env;
      if (env.SALES_SOURCE==='supabase' && env.AUTH_SESSION_STORE==='durable') {
        try {
          const token=await getSupabaseToken(env,identity.sid,identity.sub);
          salesEnv={...env,SUPABASE_READER_TOKEN:token};
        } catch {
          if(fleet) return Response.json({state:'error',message:'Não foi possível acessar a frota com a sessão atual.'},{status:503,headers:jsonHeaders});
          return new Response(JSON.stringify(dispatch?{mode:'error',message:'Não foi possível atualizar o estoque. Entre novamente se a sessão tiver expirado.',kits:[],stockAsOf:null}:{mode:'error',message:'Não foi possível atualizar a fonte privada. Entre novamente se a sessão tiver expirado.',orders:null,stock:null,asOf:null}),{headers:jsonHeaders});
        }
      }
      if(fleet) return fleetResponse(salesEnv,url.searchParams,jsonHeaders);
      if(dispatch) {
        const data=await supabaseStockData(salesEnv);
        return new Response(JSON.stringify({mode:data.mode,kits:dispatchInventory(data.stock),stockAsOf:data.stockAsOf,message:data.message||''}),{headers:jsonHeaders});
      }
      const data=await salesData(salesEnv);
      if(data.mode==='live' && env.SALES_SOURCE==='supabase')data.photos=await selectedKitPhotos(env,data);
      return new Response(JSON.stringify(data), {headers:jsonHeaders});
    }
    if (!role) return redirect('/login');
    if (url.pathname === '/mercado-livre/conectar' && request.method === 'POST') {
      if (role !== 'admin' || !sameOrigin(request)) return new Response('Acesso não permitido', {status:403,headers:headers('text/plain; charset=utf-8')});
      const authorizationHeaders=headers();
      authorizationHeaders['Content-Security-Policy']=authorizationHeaders['Content-Security-Policy'].replace("form-action 'self'","form-action 'self' https://auth.mercadolivre.com.br");
      return startMeliAuthorization(env,authorizationHeaders);
    }
    if (url.pathname === '/logout' && request.method === 'POST') {
      if (!sameOrigin(request)) return new Response('Origem inválida', { status: 403, headers: headers('text/plain; charset=utf-8') });
      if (env.AUTH_SESSION_STORE==='durable' && identity.sid) { try { await deleteSupabaseSession(env,identity.sid); } catch {} }
      return redirect('/login', `${COOKIE}=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0`);
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Método não permitido', { status: 405, headers: headers('text/plain; charset=utf-8') });
    if (['/', '/index.html', '/central', '/central/'].includes(url.pathname)) {
      return new Response(request.method === 'HEAD' ? null : hubPage(appHead,{prospecting}), {headers:headers()});
    }
    if (/^\/prospeccao\/?$/.test(url.pathname)) {
      if (!prospecting) return new Response('Entre com seu e-mail individual para acessar a prospecção.', {status:403,headers:headers('text/plain; charset=utf-8')});
      const nonce = base64url(crypto.getRandomValues(new Uint8Array(16)));
      const responseHeaders=headers('text/html; charset=utf-8',nonce);
      responseHeaders['Content-Security-Policy']=responseHeaders['Content-Security-Policy'].replace("script-src ","script-src 'self' ");
      return new Response(request.method === 'HEAD' ? null : prospectingPage(appHead,nonce,role), {headers:responseHeaders});
    }
    if (/^\/prospeccao\/visitas\/?$/.test(url.pathname)) {
      if (!prospecting) return new Response('Entre com seu e-mail individual para planejar visitas.',{status:403,headers:headers('text/plain; charset=utf-8')});
      const nonce=base64url(crypto.getRandomValues(new Uint8Array(16)));
      const responseHeaders=headers('text/html; charset=utf-8',nonce);
      responseHeaders['Content-Security-Policy']=responseHeaders['Content-Security-Policy'].replace("script-src ","script-src 'self' ");
      responseHeaders['Permissions-Policy']='geolocation=(self), camera=(), microphone=()';
      return new Response(request.method==='HEAD'?null:visitPlannerPage(appHead,nonce),{headers:responseHeaders});
    }
    const visitAsset=url.pathname.match(/^\/prospeccao\/visitas\/(visit-planner-(?:client|domain)\.mjs)$/);
    if (visitAsset) {
      if (!prospecting) return new Response('Acesso não permitido',{status:403,headers:headers('text/plain; charset=utf-8')});
      const asset=await env.PRIVATE_ASSETS.fetch(new Request('https://assets.internal/prospecting-ui/'+visitAsset[1]));
      return new Response(request.method==='HEAD'?null:asset.body,{status:asset.status,headers:headers('text/javascript; charset=utf-8')});
    }
    const prospectingAsset=url.pathname.match(/^\/prospeccao\/(prospecting-(?:client|view)\.mjs)$/);
    if (prospectingAsset) {
      if (!prospecting) return new Response('Acesso não permitido',{status:403,headers:headers('text/plain; charset=utf-8')});
      const asset=await env.PRIVATE_ASSETS.fetch(new Request('https://assets.internal/prospecting-ui/'+prospectingAsset[1]));
      return new Response(request.method==='HEAD'?null:asset.body,{status:asset.status,headers:headers('text/javascript; charset=utf-8')});
    }
    if (/^\/scanner-de-pecas\/?$/.test(url.pathname)) {
      const nonce=base64url(crypto.getRandomValues(new Uint8Array(16)));
      const responseHeaders=headers('text/html; charset=utf-8',nonce);
      responseHeaders['Content-Security-Policy'] = "default-src 'none'; script-src 'self' 'nonce-"+nonce+"'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; media-src 'self' blob:; connect-src 'self'; manifest-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'";
      responseHeaders['Permissions-Policy']='camera=(self), microphone=(), geolocation=()';
      return new Response(request.method==='HEAD'?null:scannerPage(appHead,nonce,role),{headers:responseHeaders});
    }
    if (url.pathname==='/pedido-de-compra/historico.mjs') {
      const file=await env.PRIVATE_ASSETS.fetch(new Request('https://assets.internal/scanner-ui/purchase-history-client.mjs'));
      return new Response(request.method==='HEAD'?null:file.body,{status:file.status,headers:headers('text/javascript; charset=utf-8')});
    }
    const modelAsset=url.pathname.match(/^\/scanner-de-pecas\/modelo-v1\/(tf\.min\.js|model\.json|weights\.bin)$/);
    if (modelAsset) {
      const name=modelAsset[1],asset=await env.PRIVATE_ASSETS.fetch(new Request('https://assets.internal/scanner-model/'+name));
      const type={'tf.min.js':'text/javascript','model.json':'application/json','weights.bin':'application/octet-stream'}[name];
      return new Response(request.method==='HEAD'?null:asset.body,{status:asset.status,headers:{...headers(type),'Cache-Control':asset.ok?'private, max-age=604800':'private, no-store'}});
    }
    const scannerAsset=url.pathname.match(/^\/scanner-de-pecas\/(scanner-client\.mjs|scanner-live\.mjs|scanner-object\.mjs|scanner-vision\.mjs|scanner-embedding\.mjs|scanner-planning\.mjs|scanner-runtime\.mjs|scanner-hybrid\.mjs|scanner-workbench\.mjs|scanner-views\.mjs|scanner-registration\.mjs|scanner-registration\.css|scanner-management\.mjs|scanner-management\.css|scanner\.css)$/);
    if (scannerAsset) {
      const asset=await env.PRIVATE_ASSETS.fetch(new Request('https://assets.internal/scanner-ui/'+scannerAsset[1]));
      const type=scannerAsset[1].endsWith('.css')?'text/css':'text/javascript';
      return new Response(request.method==='HEAD'?null:asset.body,{status:asset.status,headers:headers(type+'; charset=utf-8')});
    }
    if (['/painel-vendas', '/painel-vendas/'].includes(url.pathname)) {
      const nonce = base64url(crypto.getRandomValues(new Uint8Array(16)));
      return new Response(request.method === 'HEAD' ? null : dashboardPage(appHead,nonce,{privateSales:env.SALES_SOURCE==='supabase',prospecting,manualSync:role==='admin'&&salesManualSyncEnabled(env)}), {headers:headers('text/html; charset=utf-8',nonce)});
    }
    if (['/painel-vendas/tv','/painel-vendas/tv/'].includes(url.pathname)) {
      const nonce = base64url(crypto.getRandomValues(new Uint8Array(16)));
      return new Response(request.method === 'HEAD' ? null : tvPage(appHead,nonce,{privateSales:env.SALES_SOURCE==='supabase'}), {headers:headers('text/html; charset=utf-8',nonce)});
    }
    if (/^\/painel-expedicao(?:\/tv)?\/?$/.test(url.pathname)) {
      const nonce=base64url(crypto.getRandomValues(new Uint8Array(16)));
      const tv=url.pathname.replace(/\/$/,'').endsWith('/tv');
      return new Response(request.method==='HEAD'?null:dispatchPage(appHead,nonce,tv),{headers:headers('text/html; charset=utf-8',nonce)});
    }
    if (['/mercado-livre','/mercado-livre/'].includes(url.pathname)) {
      const connectionHeaders=headers();
      connectionHeaders['Content-Security-Policy']=connectionHeaders['Content-Security-Policy'].replace("form-action 'self'","form-action 'self' https://auth.mercadolivre.com.br");
      return new Response(request.method === 'HEAD' ? null : meliConnectionPage(appHead,await connectionStatus(env),role,url.searchParams.get('result')), {headers:connectionHeaders});
    }
    if (['/consulta', '/consulta/'].includes(url.pathname)) return privatePage(env, 'consulta', prospecting);
    if (['/pedido-de-compra', '/pedido-de-compra/'].includes(url.pathname)) return privatePage(env, 'pedido', prospecting);
    if (['/custos', '/custos/'].includes(url.pathname)) return privatePage(env, 'custos', prospecting);
    if (url.pathname.startsWith('/fotos/')) return privatePhoto(env, url.pathname);
    return new Response('Não encontrado', { status: 404, headers: headers('text/plain; charset=utf-8') });
  },
};

export default {
  async fetch(request,env,context){
    return withMobileInputStyles(await internalWorker.fetch(request,env,context),request.method);
  },
};
