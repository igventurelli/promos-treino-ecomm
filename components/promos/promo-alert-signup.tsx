"use client";

import { getApps, initializeApp, type FirebaseApp } from "firebase/app";
import { getId, getInstallations } from "firebase/installations";
import { getMessaging, getToken, isSupported } from "firebase/messaging";
import { useEffect, useMemo, useState } from "react";

import { defaultAlertPreferences, type AlertPreferences } from "@/lib/alert-preferences";
import { trackEvent } from "@/lib/analytics";
import { categories as fallbackCategories, type Category } from "@/lib/categories";
import type { FirebasePublicConfig } from "@/lib/firebase-public-config";
import type { CategoryOption } from "@/lib/promos";
import { whatsappGroupUrl } from "@/lib/whatsapp";

type PromoAlertSignupProps = {
  brands: string[];
  categories: CategoryOption[];
  className?: string;
  defaultBrand?: string | null;
  defaultCategory?: Category | string | null;
  firebaseConfig: FirebasePublicConfig | null;
  vapidKey: string;
};

type AlertStatus = "checking" | "unsupported" | "unconfigured" | "blocked" | "idle" | "loading" | "subscribed" | "error";

const tokenStorageKey = "promos-treino-alert-fcm-token";

function getFirebaseApp(config: FirebasePublicConfig) {
  const app = getApps()[0] as FirebaseApp | undefined;
  return app || initializeApp(config);
}

function preferenceDefaults(availableCategories: CategoryOption[], defaultCategory?: Category | string | null, defaultBrand?: string | null): AlertPreferences {
  const categoryOptions = availableCategories.length > 0 ? availableCategories : [...fallbackCategories];
  const defaultCategoryValue = categoryOptions.some((category) => category.value === defaultCategory) ? (defaultCategory as Category) : null;

  return {
    ...defaultAlertPreferences,
    brands: defaultBrand ? [defaultBrand] : [],
    categories: defaultCategoryValue ? [defaultCategoryValue] : categoryOptions.map((category) => category.value),
  };
}

export default function PromoAlertSignup({ brands, categories, className = "", defaultBrand, defaultCategory, firebaseConfig, vapidKey }: PromoAlertSignupProps) {
  const [status, setStatus] = useState<AlertStatus>("checking");
  const [message, setMessage] = useState("");
  const [fcmToken, setFcmToken] = useState("");
  const [preferences, setPreferences] = useState<AlertPreferences>(() => preferenceDefaults(categories, defaultCategory, defaultBrand));

  const availableCategories = useMemo(() => (categories.length > 0 ? categories : [...fallbackCategories]), [categories]);
  const hasSubscription = Boolean(fcmToken);

  useEffect(() => {
    let active = true;

    async function checkSupport() {
      if (!firebaseConfig || !vapidKey) {
        setStatus("unconfigured");
        return;
      }

      const supported = await isSupported().catch(() => false);
      if (!active) return;

      if (!supported || !("Notification" in window) || !("serviceWorker" in navigator)) {
        setStatus("unsupported");
        return;
      }

      if (Notification.permission === "denied") {
        setStatus("blocked");
        return;
      }

      const savedToken = window.localStorage.getItem(tokenStorageKey);
      if (savedToken && Notification.permission === "granted") {
        setFcmToken(savedToken);
        setStatus("subscribed");
        return;
      }

      setStatus("idle");
    }

    checkSupport();

    return () => {
      active = false;
    };
  }, [firebaseConfig, vapidKey]);

  const setCategory = (category: Category, checked: boolean) => {
    setPreferences((current) => {
      const nextCategories = checked ? Array.from(new Set([...current.categories, category])) : current.categories.filter((item) => item !== category);

      return {
        ...current,
        categories: nextCategories.length > 0 ? nextCategories : [category],
      };
    });
  };

  const updateBrands = (selectedBrands: string[]) => {
    setPreferences((current) => ({
      ...current,
      brands: selectedBrands,
    }));
  };

  const subscribe = async () => {
    if (!firebaseConfig || !vapidKey) {
      setStatus("unconfigured");
      return;
    }

    setStatus("loading");
    setMessage("");

    try {
      const permission = await Notification.requestPermission();

      if (permission === "denied") {
        setStatus("blocked");
        return;
      }

      if (permission !== "granted") {
        setStatus("idle");
        setMessage("Permissao ainda pendente. Ative as notificacoes para receber alertas.");
        return;
      }

      const app = getFirebaseApp(firebaseConfig);
      const messaging = getMessaging(app);
      const registration = await navigator.serviceWorker.register("/promo-alerts-sw.js");
      const token = await getToken(messaging, {
        serviceWorkerRegistration: registration,
        vapidKey,
      });

      if (!token) {
        throw new Error("Token FCM nao retornado pelo navegador.");
      }

      const installationId = await getId(getInstallations(app)).catch(() => null);

      const response = await fetch("/api/alerts/subscribe", {
        body: JSON.stringify({
          fcmToken: token,
          installationId,
          permission,
          preferences,
        }),
        headers: {
          "content-type": "application/json",
        },
        method: "POST",
      });

      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(body?.error || "Nao foi possivel salvar o alerta.");
      }

      window.localStorage.setItem(tokenStorageKey, token);
      setFcmToken(token);
      setStatus("subscribed");
      setMessage("Alertas ativos neste dispositivo.");
      trackEvent("promo_alert_subscribe", {
        brand_count: preferences.brands.length,
        category_count: preferences.categories.length,
      });
    } catch (error) {
      setStatus("error");
      setMessage(error instanceof Error ? error.message : "Falha ao ativar alertas.");
    }
  };

  const savePreferences = async () => {
    if (!fcmToken) return;

    setStatus("loading");
    setMessage("");

    try {
      const response = await fetch("/api/alerts/preferences", {
        body: JSON.stringify({
          fcmToken,
          preferences,
        }),
        headers: {
          "content-type": "application/json",
        },
        method: "PATCH",
      });

      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(body?.error || "Nao foi possivel salvar as preferencias.");
      }

      setStatus("subscribed");
      setMessage("Preferencias salvas.");
      trackEvent("promo_alert_preferences_save", {
        brand_count: preferences.brands.length,
        category_count: preferences.categories.length,
      });
    } catch (error) {
      setStatus("error");
      setMessage(error instanceof Error ? error.message : "Falha ao salvar preferencias.");
    }
  };

  const unsubscribe = async () => {
    if (!fcmToken) return;

    setStatus("loading");
    setMessage("");

    try {
      await fetch("/api/alerts/unsubscribe", {
        body: JSON.stringify({ fcmToken }),
        headers: {
          "content-type": "application/json",
        },
        method: "DELETE",
      });

      window.localStorage.removeItem(tokenStorageKey);
      setFcmToken("");
      setStatus("idle");
      setMessage("Alertas desativados neste dispositivo.");
      trackEvent("promo_alert_unsubscribe", {});
    } catch {
      setStatus("error");
      setMessage("Nao foi possivel desativar agora.");
    }
  };

  const fallback = status === "unsupported" || status === "unconfigured" || status === "blocked";

  return (
    <section className={`rounded-md border border-green-200 bg-white p-4 shadow-sm dark:border-green-900/50 dark:bg-gray-950 ${className}`}>
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-green-50 text-green-700 dark:bg-green-900/30 dark:text-green-300">
          <svg className="h-5 w-5 fill-current" viewBox="0 0 20 20" aria-hidden="true">
            <path d="M10 18a2.5 2.5 0 0 0 2.45-2h-4.9A2.5 2.5 0 0 0 10 18Zm6-5V8a6 6 0 0 0-4.5-5.8V1a1.5 1.5 0 0 0-3 0v1.2A6 6 0 0 0 4 8v5l-1.45 1.45A1 1 0 0 0 3.25 16h13.5a1 1 0 0 0 .7-1.7L16 13Z" />
          </svg>
        </div>
        <div className="min-w-0">
          <h2 className="text-base font-black text-gray-950 dark:text-gray-100">Receber alertas</h2>
          <p className="mt-1 text-sm leading-5 font-semibold text-gray-600 dark:text-gray-300">
            Seja avisado quando entrar promo boa de suplemento, tenis, smartwatch ou roupa de treino.
          </p>
        </div>
      </div>

      {fallback ? (
        <div className="mt-4 rounded-md bg-gray-50 p-3 text-sm font-semibold text-gray-600 dark:bg-gray-900 dark:text-gray-300">
          {status === "blocked" ? "As notificacoes estao bloqueadas neste navegador. Libere nas configuracoes do site ou use o grupo." : "Web Push ainda nao esta disponivel aqui. Voce ainda pode acompanhar pelo WhatsApp."}
          <a
            href={whatsappGroupUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="btn mt-3 w-full justify-center rounded-md bg-[#25D366] px-4 py-2.5 text-sm font-black text-white hover:bg-[#1ebe5d]"
          >
            Entrar no grupo
          </a>
        </div>
      ) : (
        <>
          <div className="mt-4 space-y-3">
            <fieldset>
              <legend className="mb-2 text-xs font-black tracking-normal text-gray-500 uppercase dark:text-gray-400">Categorias</legend>
              <div className="flex flex-wrap gap-2">
                {availableCategories.map((category) => (
                  <label
                    key={category.value}
                    className={
                      preferences.categories.includes(category.value)
                        ? "flex cursor-pointer items-center gap-2 rounded-full bg-gray-950 px-3 py-2 text-xs font-black text-white dark:bg-green-500 dark:text-gray-950"
                        : "flex cursor-pointer items-center gap-2 rounded-full border border-gray-200 bg-white px-3 py-2 text-xs font-bold text-gray-700 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300"
                    }
                  >
                    <input className="sr-only" type="checkbox" checked={preferences.categories.includes(category.value)} onChange={(event) => setCategory(category.value, event.target.checked)} />
                    {category.label}
                  </label>
                ))}
              </div>
            </fieldset>

            <label className="block">
              <span className="mb-2 block text-xs font-black tracking-normal text-gray-500 uppercase dark:text-gray-400">Marcas opcionais</span>
              <select
                multiple
                value={preferences.brands}
                onChange={(event) => updateBrands(Array.from(event.currentTarget.selectedOptions).map((option) => option.value))}
                className="form-select min-h-24 w-full rounded-md border-gray-200 bg-gray-50 text-sm font-semibold text-gray-900 focus:border-green-500 focus:ring-green-500 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100"
              >
                {brands.map((brand) => (
                  <option key={brand} value={brand}>
                    {brand}
                  </option>
                ))}
              </select>
              <span className="mt-1 block text-xs font-semibold text-gray-400">Deixe vazio para receber qualquer marca.</span>
            </label>
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            {hasSubscription ? (
              <>
                <button
                  type="button"
                  onClick={savePreferences}
                  disabled={status === "loading"}
                  className="btn flex-1 justify-center rounded-md bg-green-600 px-4 py-2.5 text-sm font-black text-white hover:bg-green-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  Salvar preferencias
                </button>
                <button
                  type="button"
                  onClick={unsubscribe}
                  disabled={status === "loading"}
                  className="btn justify-center rounded-md border border-gray-200 bg-white px-4 py-2.5 text-sm font-bold text-gray-600 hover:border-gray-300 hover:text-gray-950 disabled:cursor-not-allowed disabled:opacity-60 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300"
                >
                  Desativar
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={subscribe}
                disabled={status === "loading" || status === "checking"}
                className="btn w-full justify-center rounded-md bg-green-600 px-4 py-3 text-sm font-black text-white shadow-sm shadow-green-600/20 hover:bg-green-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {status === "loading" ? "Ativando..." : "Ativar alertas"}
              </button>
            )}
          </div>
        </>
      )}

      {message ? <p className="mt-3 text-xs font-bold text-gray-500 dark:text-gray-400">{message}</p> : null}
      {status === "error" ? <p className="mt-2 text-xs font-bold text-red-600 dark:text-red-300">Tente novamente em alguns instantes.</p> : null}
    </section>
  );
}
