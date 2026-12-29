import {limitedJson} from './scanner-api-body.mjs';
import {allowedUser, supabaseRpc} from './supabase-server.mjs';
import {getSupabaseToken} from './supabase-session.mjs';
import {ProspectingInputError, prospectsFromCsv, prospectingMutation, prospectingUuid} from './prospecting-domain.mjs';

const leadsPath = '/api/prospeccao/leads';
const importPath = '/api/prospeccao/importacao';
const errors = {
  invalid:[400,'Confira os dados antes de salvar.'],
  forbidden:[403,'Você não tem acesso a esta operação de prospecção.'],
  not_found:[404,'Este lead não foi encontrado.'],
  conflict:[409,'A ficha foi atualizada. Abra a versão atual antes de salvar novamente.'],
  duplicate:[409,'Já existe uma ficha para esta empresa no município informado.'],
};

function prospectingRoute(path, method) {
  if (path === leadsPath) return {allow:'GET, POST',action:method === 'GET' ? 'list' : method === 'POST' ? 'create' : null};
  if (path === importPath) return {allow:'POST',action:method === 'POST' ? 'import' : null};
  const match = /^\/api\/prospeccao\/leads\/([^/]+)(\/interacoes)?$/.exec(path);
  if (!match || !prospectingUuid.test(match[1])) return null;
  const id = match[1].toLowerCase();
  if (match[2]) return {id,allow:'POST',action:method === 'POST' ? 'interact' : null};
  return {id,allow:'GET, PATCH',action:method === 'GET' ? 'detail' : method === 'PATCH' ? 'update' : null};
}

function validImportResult(result, total, preview) {
  const keys = ['duplicates','eligible','inserted','existing'];
  return keys.every(key => Number.isSafeInteger(result[key]) && result[key] >= 0) &&
    result.duplicates + result.eligible + result.existing === total &&
    result.inserted === (preview ? 0 : result.eligible);
}

export async function prospectingApi(request, env, identity, headers, sameOrigin, fetcher = fetch) {
  const json = (data, status = 200, extra = {}) => Response.json(data, {
    status, headers:{...headers('application/json; charset=utf-8'), 'Cache-Control':'private, no-store', ...extra},
  });
  const url = new URL(request.url);
  if (!identity) return json({error:'Sessão expirada. Entre novamente.'},401);
  const role = typeof identity.sub === 'string' && prospectingUuid.test(identity.sub) ? allowedUser(env,identity.sub) : null;
  if (env.AUTH_PROVIDER !== 'supabase' || env.AUTH_SESSION_STORE !== 'durable' || role !== identity.role || !role) {
    return json({error:'Você não tem acesso à prospecção.'},403);
  }
  const route = prospectingRoute(url.pathname, request.method);
  if (!route) return json({error:'Rota de prospecção não encontrada.'},404);
  const {action, id} = route;
  if (!action) return json({error:'Método não permitido.'},405,{Allow:route.allow});
  if (action === 'import' && role !== 'admin') return json({error:errors.forbidden[1]},403);
  if (request.method !== 'GET' && (!sameOrigin(request) ||
      (!request.headers.get('Origin') && request.headers.get('Sec-Fetch-Site') !== 'same-origin'))) {
    return json({error:'Origem inválida.'},403);
  }

  let payload = id ? {id} : {};
  let source;
  try {
    if (action === 'import') {
      const body = await limitedJson(request,800000);
      if (!body || typeof body.preview !== 'boolean' || Object.keys(body).some(key => !['csv','preview'].includes(key))) {
        throw new ProspectingInputError('Envie um CSV da aba Prospecção para conferência.');
      }
      source = prospectsFromCsv(body.csv);
      payload = {rows:source.rows,preview:body.preview};
    } else if (request.method !== 'GET') {
      payload = {...payload,...prospectingMutation(action,await limitedJson(request,55000),owner => allowedUser(env,owner))};
    }
  } catch (error) {
    return json({error:error instanceof ProspectingInputError ? error.message : 'Confira os dados enviados.'},400);
  }

  try {
    const token = await getSupabaseToken(env,identity.sid,identity.sub);
    const result = await supabaseRpc(env,'rocha_prospecting',{p_action:action,p_payload:payload},token,fetcher);
    if (!result || typeof result !== 'object' || Array.isArray(result)) throw new Error('PROSPECTING_RESPONSE');
    if (result.error) {
      if (!Object.hasOwn(errors,result.error)) throw new Error('PROSPECTING_RESPONSE');
      const [status,error] = errors[result.error];
      return json({error},status);
    }
    if (action === 'list') {
      if (!Array.isArray(result.leads) || !Array.isArray(result.owners)) throw new Error('PROSPECTING_RESPONSE');
      const owners = result.owners
        .filter(user => user && typeof user.id === 'string' && prospectingUuid.test(user.id) &&
          typeof user.name === 'string' && !!allowedUser(env,user.id))
        .map(({id,name}) => ({id,name}));
      return json({leads:result.leads,owners,viewer:{id:identity.sub,role}});
    }
    if (action === 'import') {
      const {total,priorities} = source;
      if (!validImportResult(result,total,payload.preview)) throw new Error('PROSPECTING_RESPONSE');
      const {duplicates,eligible,inserted,existing} = result;
      return json({total,priorities,duplicates,eligible,inserted,existing});
    }
    if (!result.lead || typeof result.lead !== 'object') throw new Error('PROSPECTING_RESPONSE');
    if (action === 'detail') {
      if (!Array.isArray(result.history)) throw new Error('PROSPECTING_RESPONSE');
      return json({lead:result.lead,history:result.history});
    }
    return json({lead:result.lead},action === 'create' ? 201 : 200);
  } catch {
    return json({error:'A prospecção está indisponível. Tente novamente em instantes.'},503);
  }
}
