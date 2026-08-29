export type FirebasePublicConfig = {
  apiKey: string;
  appId: string;
  authDomain?: string;
  measurementId?: string;
  messagingSenderId: string;
  projectId: string;
  storageBucket?: string;
};

export function getFirebasePublicConfig(): FirebasePublicConfig | null {
  const config = {
    apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY || "",
    appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID || "",
    authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || undefined,
    measurementId: process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID || undefined,
    messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || "",
    projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "",
    storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || undefined,
  };

  if (!config.apiKey || !config.appId || !config.messagingSenderId || !config.projectId) {
    return null;
  }

  return config;
}

export function getFirebaseVapidKey() {
  return process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY || "";
}
