// Server only. Never return upstream bodies, URLs, keys or tokens to a client/log.
export function supabaseOrigin(env) {
  const url = new URL(env.SUPABASE_URL);
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || url.pathname !== '/') throw new Error('SUPABASE_CONFIG');
  return url.origin;
}

export async function supabaseRpc(env, name, body, token, fetcher = fetch) {
  if (!env.SUPABASE_API_KEY || !token) throw new Error('SUPABASE_CONFIG');
  const response = await fetcher(`${supabaseOrigin(env)}/rest/v1/rpc/${name}`, {
    method:'POST', redirect:'error', signal:AbortSignal.timeout(20000),
    headers:{apikey:env.SUPABASE_API_KEY, Authorization:`Bearer ${token}`, 'Content-Type':'application/json'},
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
      method:'POST', redirect:'error', signal:AbortSignal.timeout(15000),
      headers:{apikey:env.SUPABASE_API_KEY, 'Content-Type':'application/json'},
      body:JSON.stringify({email,password}),
    });
    if (!response.ok) return null;
    const result = await response.json();
    const id = result.user?.id;
    const role = typeof id === 'string' && /^[0-9a-f-]{36}$/i.test(id) && result.user.email_confirmed_at && result.access_token ? allowedUser(env,id) : null;
    // Supabase access/refresh tokens are deliberately discarded. The Worker issues
    // its existing eight-hour session, bound to an allowlisted UUID and project.
    return role ? {role, sub:id, provider:'supabase', project:supabaseOrigin(env)} : null;
  } catch { return null; }
}

// The one-time invitation hash is exchanged only on submission, so mail scanners
// opening the link cannot consume it. No Supabase session reaches the browser.
export async function acceptInvitation(env, hash, password, fetcher = fetch) {
  try {
    if (!/^[a-f0-9]{64}$/i.test(hash) || password.length < 12 || password.length > 128) return false;
    const origin = supabaseOrigin(env);
    const common = {apikey:env.SUPABASE_API_KEY, 'Content-Type':'application/json'};
    const verified = await fetcher(`${origin}/auth/v1/verify`, {
      method:'POST', redirect:'error', signal:AbortSignal.timeout(15000), headers:common,
      body:JSON.stringify({token_hash:hash,type:'invite'}),
    });
    if (!verified.ok) return false;
    const result = await verified.json();
    if (!result.access_token || !result.user?.email_confirmed_at || !allowedUser(env,result.user?.id)) return false;
    const updated = await fetcher(`${origin}/auth/v1/user`, {
      method:'PUT', redirect:'error', signal:AbortSignal.timeout(15000),
      headers:{...common,Authorization:`Bearer ${result.access_token}`}, body:JSON.stringify({password}),
    });
    return updated.ok;
  } catch { return false; }
}
