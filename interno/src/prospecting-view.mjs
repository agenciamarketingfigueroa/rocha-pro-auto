export const prospectingStages = {
  new:'Novo lead', contacted:'Primeiro contato realizado', waiting:'Aguardando retorno',
  interested:'Interessado', visit:'Visita agendada', proposal:'Proposta enviada',
  negotiation:'Em negociação', converted:'Convertido em cliente', lost:'Sem interesse',
};

export const prospectingChannels = {
  whatsapp:'WhatsApp', phone:'Telefone', instagram:'Instagram', visit:'Visita', other:'Outro',
};

export const prospectingFields = {
  company:'Loja/oficina', priority:'Prioridade', city:'Município', segment:'Área de atuação',
  brands:'Marcas identificadas', phone:'Telefone comercial', social:'Rede social', address:'Endereço',
  starting_point:'Por onde começar', map_url:'Link do mapa', additional_source:'Fonte adicional',
  source_contacted:'Contatado na planilha', source_notes:'Retorno/observações da planilha',
  stage:'Etapa', owner_id:'Responsável interno', contact_name:'Responsável comercial na empresa',
  products:'Produtos ou linhas de interesse', notes:'Observações', loss_reason:'Motivo de perda',
  next_action:'Próxima ação', next_action_at:'Data de retorno', first_contact_at:'Primeiro contato',
  last_contact_at:'Último contato', last_contact_channel:'Último canal',
};

export function prospectingViewTools(stages, channels, fields) {
  const zone = 'America/Sao_Paulo';
  const dateParts = new Intl.DateTimeFormat('en-GB', {
    timeZone:zone, year:'numeric', month:'2-digit', day:'2-digit',
    hour:'2-digit', minute:'2-digit', hourCycle:'h23',
  });
  const dateLabel = new Intl.DateTimeFormat('pt-BR', {timeZone:zone,dateStyle:'short',timeStyle:'short'});
  const sortText = new Intl.Collator('pt-BR',{sensitivity:'base',numeric:true});
  const escape = value => String(value ?? '').replace(/[&<>"']/g, character => ({
    '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;',
  })[character]);
  const clean = value => String(value ?? '').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim();
  const digits = value => String(value ?? '').replace(/\D/g,'');
  const brands = lead => String(lead.brands ?? '').split(/\s*(?:[,;|/\n]|\be\b)\s*/iu).filter(Boolean);
  const displayDate = value => value && Number.isFinite(Date.parse(value)) ? dateLabel.format(new Date(value)) : '';

  function localDate(value) {
    if (!value || !Number.isFinite(new Date(value).getTime())) return '';
    const parts = Object.fromEntries(dateParts.formatToParts(new Date(value)).map(({type,value}) => [type,value]));
    return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
  }

  function toIso(value) {
    if (!value) return null;
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) throw new Error('Informe uma data e hora válidas.');
    const asUtc = Date.parse(value + 'Z');
    let instant = asUtc + 3 * 60 * 60 * 1000;
    if (!Number.isFinite(instant)) throw new Error('Informe uma data e hora válidas.');
    const localAsUtc = Date.parse(localDate(instant) + 'Z');
    instant += asUtc - localAsUtc;
    if (localDate(instant) !== value) throw new Error('Informe uma data e hora válidas em Brasília.');
    return new Date(instant).toISOString();
  }

  function daysLater(day,count) {
    const date = new Date(day + 'T12:00:00Z');
    date.setUTCDate(date.getUTCDate()+count);
    return date.toISOString().slice(0,10);
  }

  const isClosed = lead => ['converted','lost'].includes(lead.stage);
  const hasContact = lead => Boolean(lead.was_contacted || lead.first_contact_at || lead.last_contact_at ||
    ['contatado','sim','yes','1','true','x'].includes(clean(lead.source_contacted)) ||
    ['contacted','waiting','interested','visit','proposal','negotiation','converted'].includes(lead.stage));

  function metrics(leads) {
    const converted = leads.filter(lead => lead.stage === 'converted').length;
    return {
      total:leads.length,
      new:leads.filter(lead => lead.stage === 'new').length,
      contacted:leads.filter(hasContact).length,
      followUp:leads.filter(lead => !isClosed(lead) && lead.next_action_at).length,
      visits:leads.filter(lead => lead.stage === 'visit').length,
      proposals:leads.filter(lead => lead.stage === 'proposal').length,
      converted,
      rate:(leads.length ? converted/leads.length : 0).toLocaleString('pt-BR',{style:'percent',maximumFractionDigits:1}),
    };
  }

  function agenda(leads,viewer,now) {
    const today = localDate(now).slice(0,10);
    const through = daysLater(today,7);
    const groups = {overdue:[],today:[],upcoming:[]};
    if (!viewer?.id) return groups;
    for (const lead of leads.filter(item => item.owner_id === viewer.id && !isClosed(item))) {
      const day = localDate(lead.next_action_at).slice(0,10);
      if (!day) continue;
      if (day < today) groups.overdue.push(lead);
      else if (day === today) groups.today.push(lead);
      else if (day <= through) groups.upcoming.push(lead);
    }
    for (const group of Object.values(groups)) group.sort((a,b) => Date.parse(a.next_action_at)-Date.parse(b.next_action_at));
    return groups;
  }

  function filtered(leads,filter) {
    const terms = clean(filter.search).split(/\s+/).filter(Boolean);
    const queryPhone = /^[\d\s+().-]+$/.test(filter.search) ? digits(filter.search) : '';
    const matches = leads.filter(lead => {
      const text = clean([lead.company,lead.phone,lead.city,lead.segment].filter(Boolean).join(' '));
      if (terms.length && !terms.every(term => text.includes(term)) && !(queryPhone && digits(lead.phone).includes(queryPhone))) return false;
      if (filter.city && clean(filter.city) !== clean(lead.city)) return false;
      if (filter.segment && clean(filter.segment) !== clean(lead.segment)) return false;
      if (filter.brand && !brands(lead).some(brand => clean(brand) === clean(filter.brand))) return false;
      if (filter.priority && filter.priority !== (lead.priority || 'unassigned')) return false;
      if (filter.owner && filter.owner !== (lead.owner_id || 'unassigned')) return false;
      if (filter.stage && filter.stage !== lead.stage) return false;
      const day = localDate(lead.next_action_at).slice(0,10);
      return !(filter.from && (!day || day < filter.from) || filter.through && (!day || day > filter.through));
    });
    const priority = lead => ({P1:1,P2:2,P3:3})[lead.priority] || 4;
    const due = lead => Date.parse(lead.next_action_at) || Number.MAX_SAFE_INTEGER;
    return matches.sort((a,b) => {
      const order = filter.sort === 'next_action' ? due(a)-due(b) : priority(a)-priority(b);
      const tie = filter.sort === 'next_action' ? priority(a)-priority(b) : due(a)-due(b);
      return order || tie || sortText.compare(a.company,b.company);
    });
  }

  function choices(values) {
    const unique = new Map(values.filter(Boolean).map(value => [clean(value),value]));
    return [...unique.values()].sort(sortText.compare).map(value => [value,value]);
  }

  function safeUrl(value) {
    try {
      const url = new URL(String(value ?? '').trim());
      if (url.protocol === 'https:' && !url.username && !url.password) return url;
    } catch {}
    return null;
  }

  function contactLinks(lead) {
    const links = [];
    const phone = String(lead.phone ?? '').match(/(?:\+?55[\s().-]*)?(?:\(?\d{2}\)?[\s.-]*)\d{4,5}[\s.-]*\d{4}(?!\d)/)?.[0];
    let phoneDigits = digits(phone);
    if (phoneDigits.length === 10 || phoneDigits.length === 11) phoneDigits = '55' + phoneDigits;
    if (/^55[1-9]\d[2-9]\d{7,8}$/.test(phoneDigits)) {
      links.push(['WhatsApp','https://wa.me/' + phoneDigits],['Ligar','tel:+' + phoneDigits]);
    }
    const social = String(lead.social ?? '').split(/\r?\n/).map(line => line.trim());
    const profile = social.map(line => safeUrl(/^(?:www\.)?instagram\.com\//i.test(line) ? 'https://' + line : line))
      .find(url => url && /^(?:www\.)?instagram\.com$/i.test(url.hostname));
    const handle = social.find(line => /^@[a-z\d._]{1,30}$/i.test(line))?.slice(1);
    if (profile) links.push(['Instagram',profile.href]);
    else if (handle) links.push(['Instagram','https://www.instagram.com/' + handle + '/']);
    const map = safeUrl(lead.map_url);
    if (map && (/^(?:maps\.app\.goo\.gl|maps\.google\.com(?:\.br)?)$/i.test(map.hostname) ||
      /^(?:www\.)?google\.com(?:\.br)?$/i.test(map.hostname) && /^\/maps(?:\/|$)/.test(map.pathname) ||
      map.hostname === 'goo.gl' && map.pathname.startsWith('/maps/'))) {
      links.push(['Google Maps',map.href]);
    } else if (lead.address) {
      const address = [lead.address,lead.city].filter(Boolean).join(', ');
      links.push(['Google Maps','https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(address)]);
    }
    return links;
  }

  function displayValue(key,value,ownerName) {
    if (value === null || value === undefined || value === '') return '';
    if (key === 'stage') return stages[value] || value;
    if (key === 'owner_id') return ownerName(value);
    if (key === 'last_contact_channel') return channels[value] || value;
    if (key.endsWith('_at')) return displayDate(value);
    if (typeof value === 'boolean') return value ? 'Sim' : 'Não';
    return String(value);
  }

  function exportCsv(leads,ownerName) {
    const columns = Object.keys(fields);
    const quote = value => {
      const text = String(value ?? '');
      const safe = /^(?:[\s\uFEFF]*[=+@-]|[\t\r\n])/u.test(text) ? "'" + text : text;
      return '"' + safe.replace(/"/g,'""') + '"';
    };
    const sourceLabels = {source_contacted:'Contatado',source_notes:'Retorno/observações'};
    const header = columns.map(key => quote(sourceLabels[key] || fields[key])).join(',');
    const rows = leads.map(lead => columns.map(key => quote(displayValue(key,lead[key],ownerName))).join(','));
    return '\uFEFF' + [header,...rows].join('\r\n');
  }

  return {escape,localDate,toIso,displayDate,metrics,agenda,filtered,choices,brands,safeUrl,contactLinks,displayValue,exportCsv};
}
