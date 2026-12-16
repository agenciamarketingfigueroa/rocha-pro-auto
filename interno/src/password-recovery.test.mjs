import test from 'node:test';
import assert from 'node:assert/strict';
import { acceptInvitation } from './supabase-server.mjs';
import { invitationPage } from './invitation.mjs';
import { runInNewContext } from 'node:vm';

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
