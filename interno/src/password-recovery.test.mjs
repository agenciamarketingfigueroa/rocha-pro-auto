import test from 'node:test';
import assert from 'node:assert/strict';
import { acceptInvitation, requestPasswordRecovery } from './supabase-server.mjs';
import { invitationPage } from './invitation.mjs';
import { runInNewContext } from 'node:vm';
import worker from './worker.mjs';
import { readFile } from 'node:fs/promises';

const origin = 'https://interno.example.test';
const recoveryPath = '/nao-sei-a-senha';
const recoveryEnv = () => ({
  AUTH_PROVIDER:'supabase', SUPABASE_URL:'https://project.example.test',
  SUPABASE_API_KEY:'synthetic-private-key', AUTH_USERS_JSON:JSON.stringify({'test-user':'admin'}),
  SESSION_SECRET:'synthetic-session-secret-at-least-thirty-two-characters',
  LOGIN_LIMITER:{limit:async()=>({success:true})},
  PRIVATE_ASSETS:{fetch:async()=>{throw new Error('must not read private assets');}},
});
const requestLink = (email, headers = {}, body) => new Request(origin + recoveryPath, {
  method:'POST', headers:{Origin:origin,'Content-Type':'application/x-www-form-urlencoded',...headers},
  body:body ?? new URLSearchParams({email}),
});

test('login oferece recuperação pública; confirmação não repete o envio e não expõe e-mail', async t => {
  const env = recoveryEnv();
  const calls = [];
  t.mock.method(globalThis,'fetch',async (url,init) => {
    calls.push({url,init});
    return new Response('{}');
  });
  const login = await worker.fetch(new Request(origin + '/login'),env);
  assert.match(await login.text(), /href="\/nao-sei-a-senha"[^>]*>Não sei a senha<\/a>/);
  const form = await worker.fetch(new Request(origin + recoveryPath),env);
  assert.equal(form.status,200);
  assert.match(await form.text(), /Enviar link por e-mail/);
  assert.equal(calls.length,0);
  const sent = await worker.fetch(requestLink(' user@example.test '),env);
  assert.equal(sent.status,303);
  assert.equal(sent.headers.get('Location'), recoveryPath + '?enviado=1');
  assert.equal(sent.headers.get('Set-Cookie'),null);
  assert.equal(calls.length,1);
  const endpoint = new URL(calls[0].url);
  assert.equal(endpoint.origin,'https://project.example.test');
  assert.equal(endpoint.pathname,'/auth/v1/recover');
  assert.equal(endpoint.searchParams.get('redirect_to'),origin + '/recuperar-senha');
  assert.deepEqual(JSON.parse(calls[0].init.body),{email:'user@example.test'});
  assert.equal(calls[0].init.headers.apikey,env.SUPABASE_API_KEY);
  assert.equal(calls[0].init.redirect,'manual');
  const confirmation = await worker.fetch(new Request(origin + sent.headers.get('Location')),env);
  const html = await confirmation.text();
  assert.match(html,/Se este e-mail tiver uma conta/);
  assert.doesNotMatch(html,/user@example|synthetic-private-key|<form/);
  assert.equal(calls.length,1);
  assert.match(confirmation.headers.get('Cache-Control'),/no-store/);
});

test('solicitação recusa origem externa, campos inválidos, excesso de tentativas e métodos incorretos', async t => {
  const env = recoveryEnv();
  let calls = 0;
  t.mock.method(globalThis,'fetch',async()=>{calls++;return new Response('{}');});
  for (const headers of [{Origin:'https://other.example'},{Origin:''},{'Sec-Fetch-Site':'cross-site'}]) {
    assert.equal((await worker.fetch(requestLink('user@example.test',headers),env)).status,403);
  }
  assert.equal((await worker.fetch(requestLink('<script>bad</script>'),env)).status,400);
  assert.equal((await worker.fetch(requestLink('user@example.test',{'Content-Type':'application/json'},'{}'),env)).status,400);
  assert.equal((await worker.fetch(requestLink('',{},'email='+'x'.repeat(2050)),env)).status,400);
  assert.equal((await worker.fetch(requestLink('user@example.test'),{...env,LOGIN_LIMITER:{limit:async()=>({success:false})}})).status,429);
  const method = await worker.fetch(new Request(origin+recoveryPath,{method:'PUT'}),env);
  assert.equal(method.status,405);
  assert.equal(method.headers.get('Allow'),'GET, POST');
  assert.equal(calls,0);
});

test('erros do provedor não revelam contas, credenciais ou detalhes internos', async t => {
  const env = recoveryEnv();
  const diagnostics=[];
  t.mock.method(console,'warn',(...args)=>diagnostics.push(args));
  for (const status of [200,400,422]) {
    t.mock.method(globalThis,'fetch',async()=>new Response('private upstream details',{status}));
    const response = await worker.fetch(requestLink('unknown@example.test'),env);
    assert.equal(response.status,303);
    assert.equal(response.headers.get('Location'),recoveryPath+'?enviado=1');
  }
  for (const status of [302,401,403,500,429]) {
    t.mock.method(globalThis,'fetch',async()=>new Response('private upstream details',{status,headers:{Location:'https://unrelated.example'}}));
    const response = await worker.fetch(requestLink('user@example.test'),env);
    assert.equal(response.status,status===429?429:503);
    assert.doesNotMatch(await response.text(),/private upstream|synthetic-private-key|user@example/);
  }
  assert.equal(await requestPasswordRecovery(env,'user@example.test',origin,async()=>{throw new Error('private');}),'unavailable');
  assert.equal(await requestPasswordRecovery(env,'user@example.test','http://unsafe.example',async()=>{throw new Error('must not call');}),'unavailable');
  assert.deepEqual(diagnostics,[
    ['password_recovery_unavailable',{reason:'upstream',status:302}],
    ['password_recovery_unavailable',{reason:'upstream',status:401}],
    ['password_recovery_unavailable',{reason:'upstream',status:403}],
    ['password_recovery_unavailable',{reason:'upstream',status:500}],
    ['password_recovery_unavailable',{reason:'network',status:0}],
    ['password_recovery_unavailable',{reason:'configuration',status:0}],
  ]);
  assert.doesNotMatch(JSON.stringify(diagnostics),/private upstream|synthetic-private-key|user@example|private|unsafe/);
});

test('recuperação fica indisponível no login legado e não abre acesso privado', async () => {
  const env = {...recoveryEnv(),AUTH_PROVIDER:undefined,ADMIN_PASSWORD:'admin-test',STAFF_PASSWORD:'staff-test'};
  const login = await worker.fetch(new Request(origin+'/login'),env);
  assert.doesNotMatch(await login.text(),/Não sei a senha/);
  assert.equal((await worker.fetch(new Request(origin+recoveryPath),env)).headers.get('Location'),'/login');
  for (const path of ['/consulta','/fotos/test.webp']) {
    assert.equal((await worker.fetch(new Request(origin+path),recoveryEnv())).headers.get('Location'),'/login');
  }
});

test('página e modelo de e-mail usam o fluxo de recuperação sem tokens de sessão no navegador', async () => {
  const html = invitationPage('nonce',true);
  assert.match(html,/<h1>Definir nova senha<\/h1>/);
  assert.match(html,/Salvar nova senha/);
  assert.match(html,/href="\/nao-sei-a-senha">Solicitar novo link/);
  const template = await readFile(new URL('../supabase/recovery-email.template.html',import.meta.url),'utf8');
  assert.match(template,/\{\{ \.SiteURL \}\}\/recuperar-senha#token_hash=\{\{ \.TokenHash \}\}/);
  assert.doesNotMatch(template,/ConfirmationURL|access_token|refresh_token/);
});

test('rota de troca verifica token e autorização antes de alterar senha, sem criar sessão', async t => {
  const env = recoveryEnv();
  let calls = 0;
  t.mock.method(globalThis,'fetch',async(url,init)=>{
    calls++;
    if(calls===1) {
      assert.equal(JSON.parse(init.body).type,'recovery');
      return Response.json({access_token:'private-recovery-token',user:{id:'test-user',email_confirmed_at:'yes'}});
    }
    assert.equal(init.method,'PUT');
    assert.equal(init.headers.Authorization,'Bearer private-recovery-token');
    return new Response(null,{status:200});
  });
  const response = await worker.fetch(new Request(origin+'/recuperar-senha',{
    method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},
    body:JSON.stringify({token_hash:'a'.repeat(56),password:'synthetic-password'}),
  }),env);
  assert.equal(response.status,204);
  assert.equal(response.headers.get('Set-Cookie'),null);
  assert.equal(await response.text(),'');
  assert.equal(calls,2);
});

test('recuperação verifica token de uso único e atualiza somente usuário autorizado', async () => {
  const env = {SUPABASE_URL:'https://example.supabase.co',SUPABASE_API_KEY:'public-test-key',AUTH_USERS_JSON:JSON.stringify({'test-user':'admin'})};
  const requests = [];
  const fetcher = async (url, init) => {
    requests.push({url,init});
    return requests.length === 1
      ? Response.json({access_token:'fake-token',user:{id:'test-user',email_confirmed_at:'2026-01-01'}})
      : new Response(null,{status:200});
  };
  assert.equal(await acceptInvitation(env,'a'.repeat(56),'fake-password-123',fetcher,'recovery'),true);
  assert.equal(JSON.parse(requests[0].init.body).type,'recovery');
  assert.equal(requests.length,2);
  assert.match(invitationPage('test-nonce',true), /fetch\('\/recuperar-senha'/);
});

test('página aceita o hash SHA-224 de 56 caracteres emitido pelo Supabase', () => {
  const html=invitationPage('nonce',true);
  const script=html.match(/<script nonce="nonce">([\s\S]*?)<\/script>/)[1];
  const form={hidden:false,addEventListener(){}};
  const message={textContent:''};
  runInNewContext(script,{URLSearchParams,location:{hash:'#token_hash='+'a'.repeat(56),pathname:'/recuperar-senha'},history:{replaceState(){}},document:{getElementById(id){return id==='form'?form:message;}}});
  assert.equal(form.hidden,false);
  assert.equal(message.textContent,'');
});

test('recuperação recusa usuário fora da lista antes de alterar a senha', async () => {
  const env={SUPABASE_URL:'https://example.supabase.co',SUPABASE_API_KEY:'public-test-key',AUTH_USERS_JSON:'{}'};
  let calls=0;
  const fetcher=async()=>{calls++;return Response.json({access_token:'fake-token',user:{id:'other',email_confirmed_at:'2026-01-01'}})};
  assert.equal(await acceptInvitation(env,'a'.repeat(64),'fake-password-123',fetcher,'recovery'),false);
  assert.equal(calls,1);
});
