create table social_connections (
  id text primary key default 'meta' check (id = 'meta'),
  page_id text not null unique,
  page_name text not null,
  instagram_account_id text unique,
  instagram_username text,
  access_token_encrypted text not null,
  status text not null default 'connected' check (status in ('connected', 'reconnect_required')),
  connected_at timestamptz not null default now(),
  token_expires_at timestamptz,
  last_synced_at timestamptz
);

create table social_oauth_attempts (
  id text primary key default 'meta' check (id = 'meta'),
  payload_encrypted text not null,
  expires_at timestamptz not null
);

create table social_conversations (
  id text primary key,
  platform text not null check (platform in ('facebook', 'instagram')),
  account_id text not null,
  participant_id text not null,
  participant_name text not null default '',
  last_message_at timestamptz not null,
  last_customer_message_at timestamptz,
  unread_count integer not null default 0 check (unread_count >= 0),
  status text not null default 'unread' check (status in ('unread', 'read', 'resolved')),
  unique (platform, account_id, participant_id)
);
create index social_conversations_activity_idx on social_conversations (last_message_at desc);

create table social_messages (
  id text primary key default gen_random_uuid()::text,
  conversation_id text not null references social_conversations(id) on delete cascade,
  external_id text not null,
  body text,
  direction text not null check (direction in ('inbound', 'outbound')),
  sent_at timestamptz not null,
  deleted_at timestamptz,
  unique (conversation_id, external_id)
);
create index social_messages_conversation_idx on social_messages (conversation_id, sent_at);

create table social_daily_insights (
  platform text not null check (platform in ('facebook', 'instagram')),
  day date not null,
  followers bigint,
  reach bigint,
  impressions bigint,
  engagement bigint,
  top_posts jsonb not null default '[]'::jsonb,
  fetched_at timestamptz not null default now(),
  primary key (platform, day)
);

alter table social_connections enable row level security;
alter table social_oauth_attempts enable row level security;
alter table social_conversations enable row level security;
alter table social_messages enable row level security;
alter table social_daily_insights enable row level security;

create or replace function ingest_social_message(
  p_conversation_id text,
  p_platform text,
  p_account_id text,
  p_participant_id text,
  p_external_message_id text,
  p_body text,
  p_direction text,
  p_sent_at timestamptz,
  p_deleted boolean default false
) returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_message_id text;
begin
  insert into social_conversations (
    id, platform, account_id, participant_id, last_message_at,
    last_customer_message_at, status
  ) values (
    p_conversation_id, p_platform, p_account_id, p_participant_id, p_sent_at,
    case when p_direction = 'inbound' then p_sent_at end, 'unread'
  )
  on conflict (platform, account_id, participant_id) do update set
    last_message_at = greatest(social_conversations.last_message_at, excluded.last_message_at),
    last_customer_message_at = case
      when p_direction = 'inbound' then greatest(
        coalesce(social_conversations.last_customer_message_at, excluded.last_customer_message_at),
        excluded.last_customer_message_at
      )
      else social_conversations.last_customer_message_at
    end;

  if p_deleted then
    update social_messages
    set body = null, deleted_at = now()
    where conversation_id = p_conversation_id and external_id = p_external_message_id;
    return;
  end if;

  insert into social_messages (conversation_id, external_id, body, direction, sent_at)
  values (p_conversation_id, p_external_message_id, p_body, p_direction, p_sent_at)
  on conflict (conversation_id, external_id) do nothing
  returning id into v_message_id;

  if v_message_id is not null and p_direction = 'inbound' then
    update social_conversations set
      unread_count = unread_count + 1,
      status = 'unread'
    where id = p_conversation_id;
  end if;
end;
$$;

revoke execute on function ingest_social_message(text, text, text, text, text, text, text, timestamptz, boolean) from public, anon, authenticated;
grant execute on function ingest_social_message(text, text, text, text, text, text, text, timestamptz, boolean) to service_role;