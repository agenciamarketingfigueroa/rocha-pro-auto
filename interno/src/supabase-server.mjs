// Server only. Never return upstream bodies, URLs, keys or tokens to a client/log.
export function supabaseOrigin(env) {
  const url = new URL(env.SUPABASE_URL);
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || url.pathname !== '/') throw new Error('SUPABASE_CONFIG');
  return url.origin;
}

export async function supabaseRpc(env, name, body, token, fetcher = fetch) {
  if (!env.SUPABASE_API_KEY || !token) throw new Error('SUPABASE_CONFIG');
  const response = await fetcher(`${supabaseOrigin(env)}/rest/v1/rpc/${name}`, {
    method:'POST', redirect:'manual', signal:AbortSignal.timeout(20000),
    headers:{apikey:env.SUPABASE_API_KEY, Authorization:`Bearer ${token}`, 'Content-Type':'application/json', ...(env.AUTH_SESSION_STORE==='durable' && env.SUPABASE_WORKER_KEY ? {'x-rocha-capability':env.SUPABASE_WORKER_KEY} : {})},
    body:JSON.stringify(body),
  });
  if (!response.ok) throw new Error('SUPABASE_UNAVAILABLE');
  return response.json();
}

export function allowedUser(env, id) {
  try {
    const users = JSON.parse(env.AUTH_USERS_JSON);
    const role = Object.hasOwn(users, id) ? users[id] : null;
    return ['admin','staff'].includes(role) ? role : null;
  } catch { return null; }
}

export async function authenticateUser(env, email, password, fetcher = fetch) {
  try {
    const response = await fetcher(`${supabaseOrigin(env)}/auth/v1/token?grant_type=password`, {
      method:'POST', redirect:'manual', signal:AbortSignal.timeout(15000),
      headers:{apikey:env.SUPABASE_API_KEY, 'Content-Type':'application/json'},
      body:JSON.stringify({email,password}),
    });
    if (!response.ok) return null;
    const result = await response.json();
    const id = result.user?.id;
    const role = typeof id === 'string' && /^[0-9a-f-]{36}$/i.test(id) && result.user.email_confirmed_at && result.access_token ? allowedUser(env,id) : null;
    // Legacy sessions discard upstream tokens. Durable sessions keep them only
    // in server-side encrypted storage, bound to the allowlisted UUID and project.
    if (!role) return null;
    const identity={role, sub:id, provider:'supabase', project:supabaseOrigin(env)};
    if (env.AUTH_SESSION_STORE==='durable') {
      if (typeof result.refresh_token!=='string' || !result.refresh_token || !Number.isFinite(result.expires_in) || result.expires_in<=0) return null;
      identity.upstream={access_token:result.access_token,refresh_token:result.refresh_token,expiresAt:Date.now()+result.expires_in*1000};
    }
    return identity;
  } catch { return null; }
}

function recoveryFailure(reason, status = 0) {
  // Fixed categories and HTTP status only: no email, body, key, URL or exception.
  console.warn('password_recovery_unavailable', {reason,status});
  return 'unavailable';
}

// Only the Worker contacts Auth. Never forward upstream bodies or keys to the browser.
export async function requestPasswordRecovery(env, email, siteOrigin, fetcher = fetch) {
  let stage = 'configuration';
  try {
    const site = new URL(siteOrigin);
    if (site.protocol !== 'https:' || site.origin !== siteOrigin || !env.SUPABASE_API_KEY) return recoveryFailure('configuration');
    const endpoint = new URL(`${supabaseOrigin(env)}/auth/v1/recover`);
    endpoint.searchParams.set('redirect_to', `${site.origin}/recuperar-senha`);
    stage = 'network';
    const response = await fetcher(endpoint.href, {
      method:'POST', redirect:'manual', signal:AbortSignal.timeout(15000),
      headers:{apikey:env.SUPABASE_API_KEY, 'Content-Type':'application/json'},
      body:JSON.stringify({email}),
    });
    if (response.status === 429) return 'limited';
    // Auth deliberately masks unknown accounts. Keep account-specific validation
    // errors generic too; only a valid recovery token plus allowlisted UUID can reset.
    return response.ok || [400,422].includes(response.status) ? 'sent' : recoveryFailure('upstream',response.status);
  } catch (error) { return recoveryFailure(stage === 'configuration' ? stage : error?.name === 'TimeoutError' ? 'timeout' : 'network'); }
}

// The one-time invitation hash is exchanged only on submission, so mail scanners
// opening the link cannot consume it. No Supabase session reaches the browser.
export async function acceptInvitation(env, hash, password, fetcher = fetch, type = 'invite') {
  try {
    if (!['invite','recovery'].includes(type) || !/^(?:[a-f0-9]{56}|[a-f0-9]{64})$/i.test(hash) || password.length < 12 || password.length > 128) return false;
    const origin = supabaseOrigin(env);
    const common = {apikey:env.SUPABASE_API_KEY, 'Content-Type':'application/json'};
    const verified = await fetcher(`${origin}/auth/v1/verify`, {
      method:'POST', redirect:'manual', signal:AbortSignal.timeout(15000), headers:common,
      body:JSON.stringify({token_hash:hash,type}),
    });
    if (!verified.ok) return false;
    const result = await verified.json();
    if (!result.access_token || !result.user?.email_confirmed_at || !allowedUser(env,result.user?.id)) return false;
    const updated = await fetcher(`${origin}/auth/v1/user`, {
      method:'PUT', redirect:'manual', signal:AbortSignal.timeout(15000),
      headers:{...common,Authorization:`Bearer ${result.access_token}`}, body:JSON.stringify({password}),
    });
    return updated.ok;
  } catch { return false; }
}
