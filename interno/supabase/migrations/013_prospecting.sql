-- Independent CRM. Uses the protected reader capability from migration 003.
begin;

create table rocha_private.prospecting_leads (
  id uuid primary key default gen_random_uuid(),
  version integer not null default 1 check (version > 0),
  company text not null check (length(company) between 1 and 200),
  priority text check (priority in ('P1','P2','P3')),
  city text,
  segment text,
  brands text,
  phone text,
  social text,
  address text,
  starting_point text,
  map_url text,
  additional_source text,
  source_contacted text,
  source_notes text,
  stage text not null default 'new' check (stage in (
    'new','contacted','waiting','interested','visit','proposal','negotiation','converted','lost'
  )),
  owner_id uuid,
  contact_name text,
  products text,
  notes text,
  loss_reason text,
  next_action text,
  next_action_at timestamptz,
  first_contact_at timestamptz,
  last_contact_at timestamptz,
  last_contact_channel text,
  was_contacted boolean not null default false,
  created_at timestamptz not null,
  updated_at timestamptz not null
);

-- Keep every past company/city identity so an old CSV cannot recreate an edited lead.
create table rocha_private.prospecting_identities (
  identity_key text primary key,
  lead_id uuid not null references rocha_private.prospecting_leads(id)
);

create table rocha_private.prospecting_history (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references rocha_private.prospecting_leads(id),
  lead_version integer not null,
  kind text not null check (kind in ('created','imported','updated','interaction')),
  actor_id uuid not null,
  created_at timestamptz not null,
  occurred_at timestamptz,
  channel text check (channel in ('whatsapp','phone','instagram','visit','other')),
  summary text,
  changes jsonb not null,
  unique (lead_id,lead_version)
);

-- Provision only existing internal administrators. An empty table denies import.
create table rocha_private.prospecting_importers (
  user_id uuid primary key references auth.users(id) on delete cascade
);

alter table rocha_private.prospecting_leads enable row level security;
alter table rocha_private.prospecting_identities enable row level security;
alter table rocha_private.prospecting_history enable row level security;
alter table rocha_private.prospecting_importers enable row level security;
revoke all on rocha_private.prospecting_leads,rocha_private.prospecting_identities,
  rocha_private.prospecting_history,rocha_private.prospecting_importers
  from public,anon,authenticated,service_role,rocha_sales_reader,rocha_sales_importer;

create function rocha_private.prospecting_identity_part(p_value text) returns text
language sql immutable set search_path='' as $$
  select regexp_replace(
    regexp_replace(lower(normalize(coalesce(p_value,''),NFKD)),U&'[\0300-\036f]','','g'),
    '[^[:alnum:]]','','g'
  );
$$;

create function rocha_private.prospecting_identity(p_company text,p_city text) returns text
language sql immutable set search_path='' as $$
  select jsonb_build_array(rocha_private.prospecting_identity_part(p_company),
    rocha_private.prospecting_identity_part(p_city))::text;
$$;

create function rocha_private.prospecting_time(p_value text) returns timestamptz
language plpgsql stable strict set search_path='' as $$
begin
  if p_value !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}([.][0-9]{1,6})?(Z|[+-][0-9]{2}:[0-9]{2})$' then
    raise invalid_parameter_value;
  end if;
  return p_value::timestamptz;
end $$;

create function rocha_private.prospecting_fields(p_fields jsonb,p_kind text) returns jsonb
language plpgsql stable set search_path='' as $$
declare
  source_fields constant text[] := array['company','priority','city','segment','brands','phone',
    'social','address','starting_point','map_url','additional_source','source_contacted','source_notes'];
  commercial_fields constant text[] := array['stage','owner_id','contact_name','products','notes',
    'loss_reason','next_action','next_action_at'];
  action_fields constant text[] := array['stage','next_action','next_action_at'];
  allowed text[];
  field_name text;
  field_value jsonb;
  value_text text;
  value_limit integer;
  result jsonb := '{}'::jsonb;
begin
  if jsonb_typeof(p_fields) is distinct from 'object' then raise invalid_parameter_value; end if;
  allowed := case p_kind
    when 'import' then source_fields
    when 'interact' then action_fields
    else source_fields || commercial_fields
  end;
  for field_name,field_value in select * from jsonb_each(p_fields) loop
    if not (field_name = any(allowed)) or jsonb_typeof(field_value) not in ('string','null') then
      raise invalid_parameter_value;
    end if;
    value_text := nullif(btrim(p_fields->>field_name,E' \t\r\n'),'');
    value_limit := case
      when field_name in ('notes','source_notes') then 12000
      when field_name in ('brands','social','address','starting_point','map_url','additional_source',
        'products','next_action','loss_reason') then 2000
      else 200
    end;
    if length(value_text)>value_limit then raise invalid_parameter_value; end if;

    case field_name
      when 'company' then
        if rocha_private.prospecting_identity_part(value_text)='' then raise invalid_parameter_value; end if;
      when 'priority' then
        if value_text is not null and value_text not in ('P1','P2','P3') then raise invalid_parameter_value; end if;
      when 'stage' then
        if value_text is null or value_text not in ('new','contacted','waiting','interested','visit',
          'proposal','negotiation','converted','lost') then raise invalid_parameter_value; end if;
      when 'owner_id' then
        if value_text is not null then
          if value_text !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
            raise invalid_parameter_value;
          end if;
          value_text := value_text::uuid::text;
        end if;
      when 'next_action_at' then
        value_text := rocha_private.prospecting_time(value_text)::text;
      else null;
    end case;
    result := result || jsonb_build_object(field_name,value_text);
  end loop;
  if p_kind in ('create','import') and not (result ? 'company') then raise invalid_parameter_value; end if;
  return result;
end $$;

create function rocha_private.prospecting_changes(p_before jsonb,p_after jsonb) returns jsonb
language sql immutable set search_path='' as $$
  select coalesce(jsonb_object_agg(f.key,jsonb_build_object('before',p_before->f.key,'after',f.value)),'{}')
  from jsonb_each(p_after) f
  where f.key not in ('id','version','created_at','updated_at','was_contacted')
    and (case when p_before ? f.key then p_before->f.key else 'null'::jsonb end) is distinct from f.value;
$$;

create function rocha_private.prospecting_has_contact(p_stage text,p_source_contacted text) returns boolean
language sql immutable set search_path='' as $$
  select coalesce(p_stage in ('contacted','waiting','interested','visit','proposal','negotiation','converted'),false)
    or lower(coalesce(p_source_contacted,'')) in ('sim','s','true','verdadeiro','contatado','x','1','yes','✓','✔','✅');
$$;

create function rocha_private.prospecting_owner_exists(p_owner uuid) returns boolean
language sql stable set search_path='' as $$
  select p_owner is null or exists (
    select 1 from auth.users u join rocha_private.reader_authorizations a on a.user_id=u.id
    where u.id=p_owner
  );
$$;

create function rocha_private.prospecting_insert(p_fields jsonb,p_kind text)
returns rocha_private.prospecting_leads
language plpgsql set search_path='' as $$
declare
  input rocha_private.prospecting_leads;
  lead rocha_private.prospecting_leads;
  event_at timestamptz := clock_timestamp();
  initial_stage text;
begin
  input := jsonb_populate_record(null::rocha_private.prospecting_leads,p_fields);
  initial_stage := coalesce(input.stage,'new');
  if p_kind='imported' and rocha_private.prospecting_has_contact(null,input.source_contacted) then
    initial_stage := 'contacted';
  end if;
  if not rocha_private.prospecting_owner_exists(input.owner_id) then raise invalid_parameter_value; end if;
  insert into rocha_private.prospecting_leads(company,priority,city,segment,brands,phone,social,address,
    starting_point,map_url,additional_source,source_contacted,source_notes,stage,owner_id,
    contact_name,products,notes,loss_reason,next_action,next_action_at,was_contacted,created_at,updated_at)
  values(input.company,input.priority,input.city,input.segment,input.brands,input.phone,input.social,input.address,
    input.starting_point,input.map_url,input.additional_source,input.source_contacted,input.source_notes,
    initial_stage,input.owner_id,input.contact_name,input.products,input.notes,input.loss_reason,
    input.next_action,input.next_action_at,rocha_private.prospecting_has_contact(initial_stage,input.source_contacted),
    event_at,event_at)
  returning * into lead;
  insert into rocha_private.prospecting_identities(identity_key,lead_id)
    values (rocha_private.prospecting_identity(lead.company,lead.city),lead.id);
  insert into rocha_private.prospecting_history(lead_id,lead_version,kind,actor_id,created_at,changes)
    values (lead.id,lead.version,p_kind,auth.uid(),event_at,rocha_private.prospecting_changes('{}',to_jsonb(lead)));
  return lead;
end $$;

create function rocha_private.prospecting_import(p_payload jsonb) returns jsonb
language plpgsql set search_path='' as $$
declare
  source_row jsonb;
  rows jsonb[] := '{}';
  keys text[] := '{}';
  row_key text;
  is_preview boolean;
  received integer;
  duplicate_count integer := 0;
  existing_count integer := 0;
  eligible integer := 0;
  p1 integer := 0;
  p2 integer := 0;
  p3 integer := 0;
begin
  if not exists (select 1 from rocha_private.prospecting_importers where user_id=auth.uid()) then
    return jsonb_build_object('error','forbidden');
  end if;
  if jsonb_typeof(p_payload->'rows') is distinct from 'array'
    or jsonb_typeof(p_payload->'preview') is distinct from 'boolean' then
    raise invalid_parameter_value;
  end if;
  received := jsonb_array_length(p_payload->'rows');
  if received not between 1 and 1000 then raise invalid_parameter_value; end if;
  is_preview := (p_payload->>'preview')::boolean;
  for source_row in select value from jsonb_array_elements(p_payload->'rows') loop
    source_row := rocha_private.prospecting_fields(source_row,'import');
    rows := array_append(rows,source_row);
    case source_row->>'priority'
      when 'P1' then p1 := p1+1;
      when 'P2' then p2 := p2+1;
      when 'P3' then p3 := p3+1;
      else null;
    end case;
  end loop;

  -- Serialize changes to identity across manual edits, creation and CSV imports.
  perform pg_advisory_xact_lock(723419,13);
  foreach source_row in array rows loop
    row_key := rocha_private.prospecting_identity(source_row->>'company',source_row->>'city');
    if row_key = any(keys) then
      duplicate_count := duplicate_count+1;
      continue;
    end if;
    keys := array_append(keys,row_key);
    if exists (select 1 from rocha_private.prospecting_identities where identity_key=row_key) then
      existing_count := existing_count+1;
    else
      eligible := eligible+1;
      if not is_preview then
        perform rocha_private.prospecting_insert(source_row,'imported');
      end if;
    end if;
  end loop;
  return jsonb_build_object('received',received,'duplicates',duplicate_count,'existing',existing_count,
    'eligible',eligible,'inserted',case when is_preview then 0 else eligible end,
    'skipped',duplicate_count+existing_count,
    'priorities',jsonb_build_object('P1',p1,'P2',p2,'P3',p3,'unassigned',received-p1-p2-p3));
end $$;

create function public.rocha_prospecting(p_action text,p_payload jsonb) returns jsonb
language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare
  lead_id_input uuid;
  current_lead rocha_private.prospecting_leads;
  revised_lead rocha_private.prospecting_leads;
  changes jsonb;
  fields jsonb;
  identity_key_input text;
  action_time timestamptz;
  logged_at timestamptz;
  channel_input text;
  summary_input text;
  detail jsonb;
begin
  perform rocha_private.authorize_authenticated_reader();
  if jsonb_typeof(p_payload) is distinct from 'object' or octet_length(p_payload::text)>5000000 then
    raise invalid_parameter_value;
  end if;

  if p_action='list' then
    return jsonb_build_object(
      'leads',coalesce((select jsonb_agg(to_jsonb(l) order by l.created_at desc,l.id)
        from rocha_private.prospecting_leads l),'[]'::jsonb),
      'owners',coalesce((select jsonb_agg(jsonb_build_object('id',u.id,'name',u.email)
        order by u.email,u.id) from auth.users u
        join rocha_private.reader_authorizations a on a.user_id=u.id where u.email is not null),'[]'::jsonb)
    );
  end if;
  if p_action='import' then return rocha_private.prospecting_import(p_payload); end if;
  if p_action='create' then
    fields := rocha_private.prospecting_fields(p_payload->'fields',p_action);
    perform pg_advisory_xact_lock(723419,13);
    identity_key_input := rocha_private.prospecting_identity(fields->>'company',fields->>'city');
    if exists (select 1 from rocha_private.prospecting_identities where identity_key=identity_key_input) then
      return jsonb_build_object('error','duplicate');
    end if;
    return jsonb_build_object('lead',rocha_private.prospecting_insert(fields,'created'));
  end if;

  if p_action is null or p_action not in ('detail','update','interact')
    or coalesce(p_payload->>'id','') !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
    raise invalid_parameter_value;
  end if;
  lead_id_input := (p_payload->>'id')::uuid;
  if p_action='detail' then
    select jsonb_build_object('lead',l,
      'history',coalesce((select jsonb_agg(to_jsonb(h)-'lead_id'-'lead_version'
        order by coalesce(h.occurred_at,h.created_at) desc,h.lead_version desc)
        from rocha_private.prospecting_history h where h.lead_id=l.id),'[]'::jsonb))
      into detail from rocha_private.prospecting_leads l where l.id=lead_id_input;
    return coalesce(detail,jsonb_build_object('error','not_found'));
  end if;

  if jsonb_typeof(p_payload->'version') is distinct from 'number'
    or coalesce(p_payload->>'version','') !~ '^[1-9][0-9]{0,9}$' then
    raise invalid_parameter_value;
  end if;
  if p_action='update' then perform pg_advisory_xact_lock(723419,13); end if;
  select * into current_lead from rocha_private.prospecting_leads where id=lead_id_input for update;
  if not found then return jsonb_build_object('error','not_found'); end if;
  if current_lead.version<>(p_payload->>'version')::integer then
    return jsonb_build_object('error','conflict');
  end if;

  logged_at := clock_timestamp();
  if p_action='update' then
    fields := rocha_private.prospecting_fields(p_payload->'fields',p_action);
  else
    fields := rocha_private.prospecting_fields(coalesce(p_payload->'fields','{}'),p_action);
    channel_input := p_payload->>'channel';
    summary_input := btrim(p_payload->>'summary',E' \t\r\n');
    if channel_input is null or channel_input not in ('whatsapp','phone','instagram','visit','other')
      or jsonb_typeof(p_payload->'summary') is distinct from 'string'
      or length(summary_input) not between 1 and 4000
      or (p_payload ? 'occurred_at' and jsonb_typeof(p_payload->'occurred_at') not in ('string','null')) then
      raise invalid_parameter_value;
    end if;
    action_time := coalesce(rocha_private.prospecting_time(p_payload->>'occurred_at'),logged_at);
    if action_time>logged_at+interval '5 minutes' then raise invalid_parameter_value; end if;
    if not (fields ? 'stage') and current_lead.stage='new' then
      fields := fields || jsonb_build_object('stage','contacted');
    end if;
    fields := fields || jsonb_build_object(
      'first_contact_at',least(current_lead.first_contact_at,action_time),
      'last_contact_at',greatest(current_lead.last_contact_at,action_time),
      'last_contact_channel',case when current_lead.last_contact_at>action_time
        then current_lead.last_contact_channel else channel_input end
    );
  end if;
  revised_lead := jsonb_populate_record(current_lead,fields);
  revised_lead.was_contacted := current_lead.was_contacted or p_action='interact'
    or rocha_private.prospecting_has_contact(revised_lead.stage,revised_lead.source_contacted);
  if revised_lead.owner_id is distinct from current_lead.owner_id
    and not rocha_private.prospecting_owner_exists(revised_lead.owner_id) then
    raise invalid_parameter_value;
  end if;
  if p_action='update' and (fields ?| array['company','city']) then
    identity_key_input := rocha_private.prospecting_identity(revised_lead.company,revised_lead.city);
    if exists (select 1 from rocha_private.prospecting_identities
      where identity_key=identity_key_input and lead_id<>lead_id_input) then
      return jsonb_build_object('error','duplicate');
    end if;
    insert into rocha_private.prospecting_identities(identity_key,lead_id)
      values (identity_key_input,lead_id_input) on conflict (identity_key) do nothing;
  end if;

  changes := rocha_private.prospecting_changes(to_jsonb(current_lead),to_jsonb(revised_lead));
  if p_action='update' and changes='{}'::jsonb then return jsonb_build_object('lead',current_lead); end if;
  update rocha_private.prospecting_leads
    set company=revised_lead.company,priority=revised_lead.priority,city=revised_lead.city,
      segment=revised_lead.segment,brands=revised_lead.brands,phone=revised_lead.phone,
      social=revised_lead.social,address=revised_lead.address,starting_point=revised_lead.starting_point,
      map_url=revised_lead.map_url,additional_source=revised_lead.additional_source,
      source_contacted=revised_lead.source_contacted,source_notes=revised_lead.source_notes,
      stage=revised_lead.stage,owner_id=revised_lead.owner_id,contact_name=revised_lead.contact_name,
      products=revised_lead.products,notes=revised_lead.notes,loss_reason=revised_lead.loss_reason,
      next_action=revised_lead.next_action,next_action_at=revised_lead.next_action_at,
      first_contact_at=revised_lead.first_contact_at,last_contact_at=revised_lead.last_contact_at,
      last_contact_channel=revised_lead.last_contact_channel,was_contacted=revised_lead.was_contacted,
      version=current_lead.version+1,updated_at=logged_at
    where id=lead_id_input returning * into revised_lead;
  insert into rocha_private.prospecting_history(lead_id,lead_version,kind,actor_id,created_at,
    occurred_at,channel,summary,changes)
    values (lead_id_input,revised_lead.version,case when p_action='interact' then 'interaction' else 'updated' end,
      auth.uid(),logged_at,action_time,channel_input,summary_input,changes);
  return jsonb_build_object('lead',revised_lead);
exception
  when data_exception then return jsonb_build_object('error','invalid');
end $$;

revoke all on function rocha_private.prospecting_identity_part(text),
  rocha_private.prospecting_identity(text,text),rocha_private.prospecting_time(text),
  rocha_private.prospecting_fields(jsonb,text),rocha_private.prospecting_changes(jsonb,jsonb),
  rocha_private.prospecting_has_contact(text,text),
  rocha_private.prospecting_owner_exists(uuid),rocha_private.prospecting_insert(jsonb,text),
  rocha_private.prospecting_import(jsonb),public.rocha_prospecting(text,jsonb)
  from public,anon,authenticated,service_role,rocha_sales_reader,rocha_sales_importer;
grant execute on function public.rocha_prospecting(text,jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
