begin;

create table rocha_private.prospecting_visit_locations (
  lead_id uuid primary key references rocha_private.prospecting_leads(id),
  address_key text not null,
  lat double precision not null check (lat between -90 and 90),
  lon double precision not null check (lon between -180 and 180),
  source text not null check (source in ('manual','map_link','geoapify')),
  confidence double precision check (confidence between 0 and 1),
  reviewed_by uuid not null,
  updated_at timestamptz not null default clock_timestamp()
);

create table rocha_private.prospecting_visit_routes (
  id uuid primary key,
  owner_id uuid not null,
  version integer not null default 1 check (version>0),
  plan jsonb not null,
  updated_at timestamptz not null default clock_timestamp()
);
create index prospecting_visit_routes_owner_idx on rocha_private.prospecting_visit_routes(owner_id,updated_at desc);

create table rocha_private.prospecting_visit_results (
  route_id uuid not null references rocha_private.prospecting_visit_routes(id),
  lead_id uuid not null references rocha_private.prospecting_leads(id),
  request_id uuid not null,
  outcome text not null check (outcome in ('completed','closed','postponed','not_found','contacted','skipped')),
  notes text check (length(notes)<=2000),
  occurred_at timestamptz not null default clock_timestamp(),
  primary key (route_id,lead_id),
  unique(route_id,request_id)
);

alter table rocha_private.prospecting_visit_locations enable row level security;
alter table rocha_private.prospecting_visit_routes enable row level security;
alter table rocha_private.prospecting_visit_results enable row level security;
revoke all on rocha_private.prospecting_visit_locations,rocha_private.prospecting_visit_routes,
  rocha_private.prospecting_visit_results from public,anon,authenticated,service_role,rocha_sales_reader,rocha_sales_importer;

create function rocha_private.prospecting_visit_detail(p_id uuid) returns jsonb
language sql stable set search_path='' as $$
  select (to_jsonb(r) - 'owner_id') || jsonb_build_object('history',coalesce((
    select jsonb_agg(to_jsonb(v)-'route_id'-'request_id' order by v.occurred_at,v.lead_id)
    from rocha_private.prospecting_visit_results v where v.route_id=r.id
  ),'[]'::jsonb)) from rocha_private.prospecting_visit_routes r where r.id=p_id and r.owner_id=auth.uid();
$$;

create function public.rocha_prospecting_visits(p_action text,p_payload jsonb) returns jsonb
language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare
  route rocha_private.prospecting_visit_routes;
  lead rocha_private.prospecting_leads;
  revised rocha_private.prospecting_leads;
  visit rocha_private.prospecting_visit_results;
  plan_input jsonb;
  route_id_input uuid;
  lead_id_input uuid;
  request_id_input uuid;
  version_input integer;
  outcome_input text;
  notes_input text;
  action_fields jsonb;
  log_text text;
  log_at timestamptz;
  address_key_input text;
  next_at timestamptz;
begin
  perform rocha_private.authorize_authenticated_reader();
  if jsonb_typeof(p_payload) is distinct from 'object' or octet_length(p_payload::text)>24000 then
    raise invalid_parameter_value;
  end if;
  if p_action='list' then
    return jsonb_build_object(
      'leads',coalesce((select jsonb_agg(jsonb_build_object('id',l.id,'company',l.company,'city',l.city,
        'priority',l.priority,'stage',l.stage,'address',l.address,'phone',l.phone,'contact_name',l.contact_name,
        'next_action_at',l.next_action_at,'map_url',l.map_url,'segment',l.segment,
        'location',case when v.lead_id is not null then to_jsonb(v)-'lead_id'-'reviewed_by'-'address_key' end) order by l.company)
        from rocha_private.prospecting_leads l left join rocha_private.prospecting_visit_locations v
        on v.lead_id=l.id and v.address_key=concat_ws(', ',nullif(l.address,''),nullif(l.city,''))),'[]'::jsonb),
      'routes',coalesce((select jsonb_agg(to_jsonb(r)-'owner_id' order by r.updated_at desc)
        from (select * from rocha_private.prospecting_visit_routes where owner_id=auth.uid() order by updated_at desc limit 60) r),'[]'::jsonb));
  end if;

  if p_action='location' then
    lead_id_input := (p_payload->>'id')::uuid;
    select * into lead from rocha_private.prospecting_leads where id=lead_id_input for update;
    if not found then return jsonb_build_object('error','not_found'); end if;
    address_key_input := concat_ws(', ',nullif(lead.address,''),nullif(lead.city,''));
    if p_payload->>'address_key' is distinct from address_key_input then return jsonb_build_object('error','conflict'); end if;
    insert into rocha_private.prospecting_visit_locations(lead_id,address_key,lat,lon,source,confidence,reviewed_by)
      values(lead.id,address_key_input,(p_payload->>'lat')::double precision,(p_payload->>'lon')::double precision,
        p_payload->>'source',(p_payload->>'confidence')::double precision,auth.uid())
    on conflict(lead_id) do update set address_key=excluded.address_key,lat=excluded.lat,lon=excluded.lon,
      source=excluded.source,confidence=excluded.confidence,reviewed_by=excluded.reviewed_by,updated_at=clock_timestamp()
      where excluded.source='manual' or rocha_private.prospecting_visit_locations.address_key<>excluded.address_key;
    return jsonb_build_object('location',(select to_jsonb(v)-'lead_id'-'reviewed_by'-'address_key'
      from rocha_private.prospecting_visit_locations v where v.lead_id=lead.id));
  end if;

  route_id_input := (p_payload->>'id')::uuid;
  if route_id_input is null then raise invalid_parameter_value; end if;
  if p_action='detail' then
    return coalesce(rocha_private.prospecting_visit_detail(route_id_input),jsonb_build_object('error','not_found'));
  end if;

  version_input := (p_payload->>'version')::integer;
  if version_input is null or version_input<0 then raise invalid_parameter_value; end if;
  if p_action='save' then
    plan_input := p_payload->'plan';
    if jsonb_typeof(plan_input) is distinct from 'object' or jsonb_typeof(plan_input->'stops') is distinct from 'array'
       or jsonb_array_length(plan_input->'stops')>8 or (plan_input->>'date')::date is null
       or coalesce(plan_input->>'depart','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
       or coalesce((plan_input->>'minutes')::integer,0) not between 5 and 240
       or coalesce(plan_input#>>'{origin,kind}','') not in ('base','address','current')
       or coalesce(plan_input#>>'{end,kind}','') not in ('return','address','last')
       or (select count(distinct s->>'id') from jsonb_array_elements(plan_input->'stops') s)<>jsonb_array_length(plan_input->'stops')
       or exists(select 1 from jsonb_array_elements(plan_input->'stops') s where not exists(
         select 1 from rocha_private.prospecting_leads l where l.id=(s->>'id')::uuid)) then
      raise invalid_parameter_value;
    end if;
    if version_input=0 then
      if jsonb_array_length(plan_input->'stops')<1 then raise invalid_parameter_value; end if;
      insert into rocha_private.prospecting_visit_routes(id,owner_id,plan) values(route_id_input,auth.uid(),plan_input)
        on conflict(id) do nothing;
    end if;
    select * into route from rocha_private.prospecting_visit_routes where id=route_id_input and owner_id=auth.uid() for update;
    if not found then return jsonb_build_object('error','not_found'); end if;
    if route.plan=plan_input then return rocha_private.prospecting_visit_detail(route.id); end if;
    if route.version<>version_input then return jsonb_build_object('error','conflict'); end if;
    if exists(select 1 from jsonb_array_elements(plan_input->'stops') s join rocha_private.prospecting_visit_results v
      on v.route_id=route.id and v.lead_id=(s->>'id')::uuid) then return jsonb_build_object('error','conflict'); end if;
    update rocha_private.prospecting_visit_routes set plan=plan_input,version=version+1,updated_at=clock_timestamp() where id=route.id;
    return rocha_private.prospecting_visit_detail(route.id);
  end if;

  if p_action<>'record' or p_action is null then raise invalid_parameter_value; end if;
  select * into route from rocha_private.prospecting_visit_routes where id=route_id_input and owner_id=auth.uid() for update;
  if not found then return jsonb_build_object('error','not_found'); end if;
  lead_id_input := (p_payload->>'lead_id')::uuid;
  request_id_input := (p_payload->>'request_id')::uuid;
  select * into visit from rocha_private.prospecting_visit_results where route_id=route.id and request_id=request_id_input;
  if found then
    if visit.lead_id=lead_id_input then return rocha_private.prospecting_visit_detail(route.id); end if;
    return jsonb_build_object('error','conflict');
  end if;
  if route.version<>version_input or route.plan#>>'{stops,0,id}' is distinct from lead_id_input::text then
    return jsonb_build_object('error','conflict');
  end if;
  outcome_input := p_payload->>'outcome';
  notes_input := nullif(btrim(p_payload->>'notes'),'');
  action_fields := rocha_private.prospecting_fields(coalesce(p_payload->'fields','{}'),'interact');
  if action_fields ? 'stage' then raise invalid_parameter_value; end if;
  next_at := (action_fields->>'next_action_at')::timestamptz;
  log_text := case outcome_input when 'completed' then 'Visita concluída' when 'closed' then 'Cliente fechado'
    when 'postponed' then 'Visita adiada' when 'not_found' then 'Cliente não encontrado'
    when 'contacted' then 'Contato realizado na visita' when 'skipped' then 'Parada pulada' end;
  if log_text is null or request_id_input is null or length(notes_input)>2000 then raise invalid_parameter_value; end if;
  log_at := clock_timestamp();
  select * into lead from rocha_private.prospecting_leads where id=lead_id_input for update;
  if not found then return jsonb_build_object('error','not_found'); end if;

  update rocha_private.prospecting_leads set version=version+1,updated_at=log_at,
    next_action=case when action_fields ? 'next_action' then action_fields->>'next_action' else lead.next_action end,
    next_action_at=case when action_fields ? 'next_action_at' then next_at else lead.next_action_at end,
    first_contact_at=case when outcome_input='contacted' then least(lead.first_contact_at,log_at) else lead.first_contact_at end,
    last_contact_at=case when outcome_input='contacted' then greatest(lead.last_contact_at,log_at) else lead.last_contact_at end,
    last_contact_channel=case when outcome_input='contacted' and (lead.last_contact_at is null or lead.last_contact_at<=log_at) then 'visit' else lead.last_contact_channel end,
    was_contacted=lead.was_contacted or outcome_input='contacted'
    where id=lead.id returning * into revised;
  insert into rocha_private.prospecting_history(lead_id,lead_version,kind,actor_id,created_at,occurred_at,channel,summary,changes)
    values(lead.id,revised.version,case when outcome_input='contacted' then 'interaction' else 'updated' end,
      auth.uid(),log_at,log_at,'visit',concat_ws(E'\n',log_text,notes_input),rocha_private.prospecting_changes(to_jsonb(lead),to_jsonb(revised)));
  insert into rocha_private.prospecting_visit_results(route_id,lead_id,request_id,outcome,notes,occurred_at)
    values(route.id,lead.id,request_id_input,outcome_input,notes_input,log_at);
  plan_input := jsonb_set(route.plan,'{stops}',(route.plan->'stops')-0);
  if plan_input->>'priority'=lead_id_input::text then plan_input := jsonb_set(plan_input,'{priority}','null'); end if;
  update rocha_private.prospecting_visit_routes set plan=plan_input,
    version=version+1,updated_at=log_at where id=route.id;
  return rocha_private.prospecting_visit_detail(route.id);
exception when data_exception or check_violation or not_null_violation then
  return jsonb_build_object('error','invalid');
end $$;

revoke all on function rocha_private.prospecting_visit_detail(uuid) from public,anon,authenticated,service_role;
revoke all on function public.rocha_prospecting_visits(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.rocha_prospecting_visits(text,jsonb) to authenticated;
commit;
