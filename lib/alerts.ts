import { getApps, initializeApp, applicationDefault, cert } from "firebase-admin/app";
import { getMessaging, type MessagingPayload } from "firebase-admin/messaging";

import { normalizeAlertPreferences, type AlertPreferences } from "./alert-preferences";
import { categories, type Category } from "./categories";
import { getPool } from "./db";
import { categoryLabel, formatCurrency } from "./promo-format";

type AlertSubscriptionRow = {
  brands: string[];
  categories: Category[];
  fcm_token: string;
  id: string;
};

type AlertPromoRow = {
  brand_name: string | null;
  category: Category | null;
  discount_percentage: string | null;
  id: string;
  image_url: string | null;
  new_price: string | null;
  product_name: string;
  relevance_score: string;
};

export type SubscribeToAlertsInput = {
  fcmToken: string;
  installationId?: string | null;
  permission?: string | null;
  preferences: Partial<AlertPreferences>;
  userAgent?: string | null;
};

function getFirebaseAdminApp() {
  const app = getApps()[0];
  if (app) return app;

  const projectId = process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n");

  if (projectId && clientEmail && privateKey) {
    return initializeApp({
      credential: cert({
        clientEmail,
        privateKey,
        projectId,
      }),
      projectId,
    });
  }

  return initializeApp({
    credential: applicationDefault(),
    projectId,
  });
}

function getAbsolutePromoUrl(promoId: string) {
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || process.env.SITE_URL || "http://localhost:3000";
  return new URL(`/p/${promoId}`, siteUrl).toString();
}

function alertTitle(promo: AlertPromoRow) {
  const price = formatCurrency(promo.new_price ? Number(promo.new_price) : null);
  return price ? `${price} em ${promo.product_name}` : `Promo fitness: ${promo.product_name}`;
}

function alertBody(promo: AlertPromoRow) {
  const parts = [categoryLabel(promo.category)];

  if (promo.discount_percentage) {
    parts.push(`${Math.round(Number(promo.discount_percentage))}% OFF`);
  }

  if (promo.brand_name) {
    parts.push(promo.brand_name);
  }

  return parts.join(" • ");
}

export async function subscribeToAlerts(input: SubscribeToAlertsInput) {
  const preferences = normalizeAlertPreferences(input.preferences);
  const { rows } = await getPool().query<{ id: string }>(
    `
      insert into promos_treino.promo_alert_subscriptions (
        fcm_token,
        installation_id,
        categories,
        brands,
        permission,
        user_agent,
        disabled_at,
        last_seen_at,
        updated_at
      )
      values ($1, $2, $3, $4, $5, $6, null, now(), now())
      on conflict (fcm_token) do update set
        installation_id = excluded.installation_id,
        categories = excluded.categories,
        brands = excluded.brands,
        permission = excluded.permission,
        user_agent = excluded.user_agent,
        disabled_at = null,
        last_seen_at = now(),
        updated_at = now()
      returning id::text
    `,
    [input.fcmToken, input.installationId || null, preferences.categories, preferences.brands, input.permission || null, input.userAgent || null],
  );

  return {
    id: rows[0]?.id,
    preferences,
  };
}

export async function updateAlertPreferences(fcmToken: string, input: Partial<AlertPreferences>) {
  const preferences = normalizeAlertPreferences(input);
  const { rowCount } = await getPool().query(
    `
      update promos_treino.promo_alert_subscriptions
      set categories = $2,
        brands = $3,
        disabled_at = null,
        last_seen_at = now(),
        updated_at = now()
      where fcm_token = $1
    `,
    [fcmToken, preferences.categories, preferences.brands],
  );

  return {
    found: (rowCount || 0) > 0,
    preferences,
  };
}

export async function unsubscribeFromAlerts(fcmToken: string) {
  const { rowCount } = await getPool().query(
    `
      update promos_treino.promo_alert_subscriptions
      set disabled_at = now(),
        updated_at = now()
      where fcm_token = $1
    `,
    [fcmToken],
  );

  return (rowCount || 0) > 0;
}

async function getAlertPromo(id: string) {
  if (!/^\d+$/.test(id)) return null;

  const { rows } = await getPool().query<AlertPromoRow>(
    `
      select
        id::text,
        category,
        product_name,
        brand_name,
        new_price,
        discount_percentage,
        image_url,
        relevance_score
      from promos_treino.promos
      where id = $1
        and should_send = true
        and is_relevant = true
        and created_at >= now() - interval '24 hours'
      limit 1
    `,
    [id],
  );

  return rows[0] || null;
}

async function getMatchingSubscriptions(promo: AlertPromoRow) {
  const categoryValues = categories.map((category) => category.value);
  const category = promo.category && categoryValues.includes(promo.category) ? promo.category : null;

  const { rows } = await getPool().query<AlertSubscriptionRow>(
    `
      select id::text, fcm_token, categories, brands
      from promos_treino.promo_alert_subscriptions
      where disabled_at is null
        and ($1::text is null or cardinality(categories) = 0 or $1 = any(categories))
        and ($2::text is null or cardinality(brands) = 0 or $2 = any(brands))
      order by updated_at desc
      limit 500
    `,
    [category, promo.brand_name],
  );

  return rows;
}

async function reserveDelivery(subscriptionId: string, promoId: string) {
  const { rowCount } = await getPool().query(
    `
      insert into promos_treino.promo_alert_deliveries (subscription_id, promo_id)
      values ($1, $2)
      on conflict (subscription_id, promo_id) do nothing
    `,
    [subscriptionId, promoId],
  );

  return (rowCount || 0) > 0;
}

async function markDelivery(subscriptionId: string, promoId: string, status: "sent" | "failed", error?: string) {
  await getPool().query(
    `
      update promos_treino.promo_alert_deliveries
      set status = $3,
        error = $4,
        sent_at = case when $3 = 'sent' then now() else sent_at end
      where subscription_id = $1 and promo_id = $2
    `,
    [subscriptionId, promoId, status, error ? error.slice(0, 500) : null],
  );
}

async function disableSubscription(subscriptionId: string) {
  await getPool().query(
    `
      update promos_treino.promo_alert_subscriptions
      set disabled_at = now(), updated_at = now()
      where id = $1
    `,
    [subscriptionId],
  );
}

function shouldDisableToken(error: unknown) {
  const code = typeof error === "object" && error && "code" in error ? String((error as { code?: unknown }).code) : "";
  return code === "messaging/registration-token-not-registered" || code === "messaging/invalid-registration-token";
}

export async function sendPromoAlert(promoId: string) {
  const promo = await getAlertPromo(promoId);
  if (!promo) {
    return {
      failed: 0,
      matched: 0,
      promoFound: false,
      sent: 0,
      skipped: 0,
    };
  }

  const subscriptions = await getMatchingSubscriptions(promo);
  const messaging = getMessaging(getFirebaseAdminApp());
  const link = getAbsolutePromoUrl(promo.id);
  const notification = {
    body: alertBody(promo),
    image: promo.image_url || undefined,
    title: alertTitle(promo),
  };

  let failed = 0;
  let sent = 0;
  let skipped = 0;

  for (const subscription of subscriptions) {
    const reserved = await reserveDelivery(subscription.id, promo.id);
    if (!reserved) {
      skipped += 1;
      continue;
    }

    try {
      const payload: MessagingPayload = {
        data: {
          promoId: promo.id,
          url: link,
        },
        notification,
      };

      await messaging.send({
        data: payload.data,
        notification: payload.notification,
        token: subscription.fcm_token,
        webpush: {
          fcmOptions: {
            link,
          },
          notification: {
            body: notification.body,
            icon: "/favicon/favicon.svg",
            image: notification.image,
            tag: `promo-alert-${promo.id}`,
            title: notification.title,
          },
        },
      });

      sent += 1;
      await markDelivery(subscription.id, promo.id, "sent");
    } catch (error) {
      failed += 1;
      await markDelivery(subscription.id, promo.id, "failed", error instanceof Error ? error.message : "Failed to send alert");

      if (shouldDisableToken(error)) {
        await disableSubscription(subscription.id);
      }
    }
  }

  return {
    failed,
    matched: subscriptions.length,
    promoFound: true,
    sent,
    skipped,
  };
}
