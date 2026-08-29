-- V1 de alertas de promocoes via Web Push / Firebase Cloud Messaging.
-- Rode manualmente no banco antes de ativar os endpoints de alerta.

create schema if not exists promos_treino;

create table if not exists promos_treino.promo_alert_subscriptions (
  id bigserial primary key,
  fcm_token text not null unique,
  installation_id text,
  categories text[] not null default '{}',
  brands text[] not null default '{}',
  permission text,
  user_agent text,
  disabled_at timestamptz,
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists promos_treino.promo_alert_deliveries (
  id bigserial primary key,
  subscription_id bigint not null references promos_treino.promo_alert_subscriptions(id) on delete cascade,
  promo_id text not null,
  status text not null default 'pending',
  error text,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  unique(subscription_id, promo_id)
);

create index if not exists promo_alert_subscriptions_active_idx
  on promos_treino.promo_alert_subscriptions (updated_at desc)
  where disabled_at is null;

create index if not exists promo_alert_subscriptions_categories_idx
  on promos_treino.promo_alert_subscriptions using gin (categories);

create index if not exists promo_alert_subscriptions_brands_idx
  on promos_treino.promo_alert_subscriptions using gin (brands);

create index if not exists promo_alert_deliveries_promo_idx
  on promos_treino.promo_alert_deliveries (promo_id, status);
