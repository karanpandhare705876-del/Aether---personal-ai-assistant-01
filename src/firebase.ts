import { type FirebaseApp, getApps, initializeApp } from "firebase/app";
import {
  type Auth,
  GoogleAuthProvider,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from "firebase/auth";
import {
  type Firestore,
  doc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
} from "firebase/firestore";
import {
  type FirebaseStorage,
  deleteObject,
  getDownloadURL,
  getStorage,
  ref as storageRef,
  uploadBytes,
} from "firebase/storage";
import rawAppletConfig from "../firebase-applet-config.json";

export interface FirebaseUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL?: string | null;
}

export enum OperationType {
  CREATE = "create",
  UPDATE = "update",
  DELETE = "delete",
  LIST = "list",
  GET = "get",
  WRITE = "write",
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId: string | undefined;
    email: string | null | undefined;
    emailVerified: boolean | undefined;
    isAnonymous: boolean | undefined;
    tenantId: string | null | undefined;
    providerInfo: Array<{
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }>;
  };
}

export interface FirebaseConnectionDiagnostics {
  configured: boolean;
  projectId: string | null;
  databaseId: string | null;
  storageBucket: string | null;
  authDomain: string | null;
  reachable: boolean;
  offlineDetected: boolean;
  lastCheckedAt: number | null;
  lastError: string | null;
  configSource: "env" | "firebase-applet-config.json" | "unconfigured";
}

interface ResolvedFirebaseConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  appId: string;
  firestoreDatabaseId?: string;
  storageBucket?: string;
  messagingSenderId?: string;
}

function readEnvStr(key: string): string {
  try {
    const val = (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.[key];
    return typeof val === "string" ? val.trim() : "";
  } catch {
    return "";
  }
}

function resolveFirebaseConfig(): {
  config: ResolvedFirebaseConfig | null;
  source: "env" | "firebase-applet-config.json" | "unconfigured";
} {
  const envApiKey = readEnvStr("VITE_FIREBASE_API_KEY");
  const envProjectId = readEnvStr("VITE_FIREBASE_PROJECT_ID");
  const envAppId = readEnvStr("VITE_FIREBASE_APP_ID");
  const envAuthDomain = readEnvStr("VITE_FIREBASE_AUTH_DOMAIN");
  const envDbId =
    readEnvStr("VITE_FIREBASE_DATABASE_ID") ||
    readEnvStr("VITE_FIREBASE_FIRESTORE_DATABASE_ID");
  const envBucket = readEnvStr("VITE_FIREBASE_STORAGE_BUCKET");
  const envSender = readEnvStr("VITE_FIREBASE_MESSAGING_SENDER_ID");

  const fileCfg = rawAppletConfig as Partial<ResolvedFirebaseConfig> | undefined;
  const apiKey = envApiKey || fileCfg?.apiKey || "";
  const projectId = envProjectId || fileCfg?.projectId || "";
  const appId = envAppId || fileCfg?.appId || "";
  const authDomain =
    envAuthDomain || fileCfg?.authDomain || (projectId ? `${projectId}.firebaseapp.com` : "");

  if (!apiKey || !projectId || !appId || !authDomain) {
    return { config: null, source: "unconfigured" };
  }

  return {
    config: {
      apiKey,
      authDomain,
      projectId,
      appId,
      firestoreDatabaseId: envDbId || fileCfg?.firestoreDatabaseId || undefined,
      storageBucket: envBucket || fileCfg?.storageBucket || `${projectId}.firebasestorage.app`,
      messagingSenderId: envSender || fileCfg?.messagingSenderId || undefined,
    },
    source: envApiKey && envProjectId ? "env" : "firebase-applet-config.json",
  };
}

const resolved = resolveFirebaseConfig();

let app: FirebaseApp | null = null;
let auth: Auth | null = null;
let db: Firestore | null = null;
let storage: FirebaseStorage | null = null;

if (resolved.config) {
  app = getApps().length > 0 ? getApps()[0] : initializeApp(resolved.config);
  auth = getAuth(app);
  const databaseId = resolved.config.firestoreDatabaseId || undefined;
  try {
    // Auto-detect long polling so WebChannel works natively when supported and falls back
    // cleanly inside restrictive proxies or sandboxed iframes without triggering false unavailable errors.
    db = initializeFirestore(
      app,
      {
        experimentalAutoDetectLongPolling: true,
        ignoreUndefinedProperties: true,
      },
      databaseId
    );
  } catch {
    db = databaseId ? getFirestore(app, databaseId) : getFirestore(app);
  }
  storage = getStorage(app);
}

const connectionDiagnostics: FirebaseConnectionDiagnostics = {
  configured: Boolean(resolved.config && app && auth && db),
  projectId: resolved.config?.projectId ?? null,
  databaseId: resolved.config?.firestoreDatabaseId ?? "(default)",
  storageBucket: resolved.config?.storageBucket ?? null,
  authDomain: resolved.config?.authDomain ?? null,
  reachable: false,
  offlineDetected: false,
  lastCheckedAt: null,
  lastError: resolved.config ? null : "Firebase configuration missing (check firebase-applet-config.json or VITE_FIREBASE_* env vars).",
  configSource: resolved.source,
};

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth?.currentUser?.uid,
      email: auth?.currentUser?.email,
      emailVerified: auth?.currentUser?.emailVerified,
      isAnonymous: auth?.currentUser?.isAnonymous,
      tenantId: auth?.currentUser?.tenantId,
      providerInfo:
        auth?.currentUser?.providerData.map((provider) => ({
          providerId: provider.providerId,
          displayName: provider.displayName,
          email: provider.email,
          photoUrl: provider.photoURL,
        })) ?? [],
    },
    operationType,
    path,
  };
  console.error("Firestore Error: ", JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

function isClientOfflineError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes("the client is offline") ||
    msg.includes("Failed to get document because the client is offline") ||
    msg.includes("Could not reach Cloud Firestore backend") ||
    /unavailable/i.test(msg)
  );
}

let inFlightConnectionTest: Promise<FirebaseConnectionDiagnostics> | null = null;

async function probeFirestoreRestReachability(): Promise<
  "reachable" | "config_error" | "unreachable"
> {
  const cfg = resolved.config;
  if (!cfg || typeof fetch !== "function") return "unreachable";
  const dbSegment = encodeURIComponent(cfg.firestoreDatabaseId || "(default)");
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    cfg.projectId
  )}/databases/${dbSegment}/documents/test/connection?key=${encodeURIComponent(cfg.apiKey)}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const resp = await fetch(url, { method: "GET", signal: controller.signal });
    // 200 or 403 confirms the configured Firestore database is live and reachable.
    if (resp.status === 200 || resp.status === 403 || resp.status === 401) {
      return "reachable";
    }
    if (resp.status === 400 || resp.status === 404) {
      return "config_error";
    }
    return "unreachable";
  } catch {
    return "unreachable";
  } finally {
    clearTimeout(timer);
  }
}

export async function testConnection(): Promise<FirebaseConnectionDiagnostics> {
  if (!db) {
    connectionDiagnostics.reachable = false;
    connectionDiagnostics.lastCheckedAt = Date.now();
    return { ...connectionDiagnostics };
  }

  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    connectionDiagnostics.reachable = false;
    connectionDiagnostics.offlineDetected = true;
    connectionDiagnostics.lastError = "Browser reports offline network status.";
    connectionDiagnostics.lastCheckedAt = Date.now();
    return { ...connectionDiagnostics };
  }

  if (inFlightConnectionTest) {
    return inFlightConnectionTest;
  }

  inFlightConnectionTest = (async (): Promise<FirebaseConnectionDiagnostics> => {
    const probe = async (): Promise<void> => {
      await getDocFromServer(doc(db!, "test", "connection"));
    };

    try {
      await probe();
      connectionDiagnostics.reachable = true;
      connectionDiagnostics.offlineDetected = false;
      connectionDiagnostics.lastError = null;
    } catch (firstError) {
      if (isClientOfflineError(firstError)) {
        await new Promise((resolve) => setTimeout(resolve, 1500));
        try {
          await probe();
          connectionDiagnostics.reachable = true;
          connectionDiagnostics.offlineDetected = false;
          connectionDiagnostics.lastError = null;
          connectionDiagnostics.lastCheckedAt = Date.now();
          return { ...connectionDiagnostics };
        } catch (retryError) {
          connectionDiagnostics.lastCheckedAt = Date.now();
          if (isClientOfflineError(retryError)) {
            const restStatus = await probeFirestoreRestReachability();
            if (restStatus === "reachable") {
              connectionDiagnostics.reachable = true;
              connectionDiagnostics.offlineDetected = false;
              connectionDiagnostics.lastError = null;
            } else if (restStatus === "config_error") {
              connectionDiagnostics.reachable = false;
              connectionDiagnostics.offlineDetected = false;
              connectionDiagnostics.lastError =
                "Firebase project or database ID rejected by Cloud Firestore.";
              console.error("Please check your Firebase configuration (invalid project or database ID).");
            } else {
              connectionDiagnostics.reachable = false;
              connectionDiagnostics.offlineDetected = true;
              connectionDiagnostics.lastError =
                "Cloud Firestore is currently unreachable from this network.";
            }
          } else {
            connectionDiagnostics.reachable = true;
            connectionDiagnostics.offlineDetected = false;
            connectionDiagnostics.lastError = null;
          }
          return { ...connectionDiagnostics };
        }
      }

      const msg = firstError instanceof Error ? firstError.message : String(firstError);
      if (/permission-denied|Missing or insufficient permissions/i.test(msg)) {
        // Expected when unauthenticated against strict rules: confirms Firestore server IS reachable.
        connectionDiagnostics.reachable = true;
        connectionDiagnostics.offlineDetected = false;
        connectionDiagnostics.lastError = null;
      } else if (/not-found/i.test(msg)) {
        connectionDiagnostics.reachable = true;
        connectionDiagnostics.offlineDetected = false;
        connectionDiagnostics.lastError = null;
      } else {
        const restStatus = await probeFirestoreRestReachability();
        connectionDiagnostics.reachable = restStatus === "reachable";
        connectionDiagnostics.offlineDetected = restStatus === "unreachable";
        connectionDiagnostics.lastError =
          restStatus === "reachable"
            ? null
            : "Could not verify Cloud Firestore connection.";
      }
    }
    connectionDiagnostics.lastCheckedAt = Date.now();
    return { ...connectionDiagnostics };
  })();

  try {
    return await inFlightConnectionTest;
  } finally {
    inFlightConnectionTest = null;
  }
}

if (typeof window !== "undefined" && db) {
  void testConnection();
  window.addEventListener("online", () => {
    void testConnection();
  });
}

export function getFirebaseConnectionDiagnostics(): FirebaseConnectionDiagnostics {
  return { ...connectionDiagnostics };
}

export function getFirebaseServices(): {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
  storage: FirebaseStorage | null;
} | null {
  if (!app || !auth || !db) return null;
  return { app, auth, db, storage };
}

function mapFirebaseUser(user: User | null): FirebaseUser | null {
  if (!user) return null;
  return {
    uid: user.uid,
    email: user.email,
    displayName: user.displayName,
    photoURL: user.photoURL,
  };
}

export const GOOGLE_WORKSPACE_SCOPES = [
  "https://www.googleapis.com/auth/gmail.readonly",
  "https://www.googleapis.com/auth/gmail.compose",
  "https://www.googleapis.com/auth/calendar.events",
  "https://www.googleapis.com/auth/drive.readonly",
  "https://www.googleapis.com/auth/drive.file",
  "https://www.googleapis.com/auth/spreadsheets",
] as const;

let cachedWorkspaceAccessToken: string | null = null;
let isWorkspaceSigningIn = false;

export function getWorkspaceAccessToken(): string | null {
  return cachedWorkspaceAccessToken;
}

export function clearWorkspaceAccessToken(): void {
  cachedWorkspaceAccessToken = null;
}

export function subscribeFirebaseAuth(
  callback: (user: FirebaseUser | null) => void
): () => void {
  if (!auth) {
    cachedWorkspaceAccessToken = null;
    callback(null);
    return () => {};
  }
  return onAuthStateChanged(auth, (user) => {
    if (!user && !isWorkspaceSigningIn) {
      cachedWorkspaceAccessToken = null;
    }
    callback(mapFirebaseUser(user));
  });
}

export async function signInWithGooglePopup(): Promise<FirebaseUser> {
  if (!auth) {
    throw new Error(
      "Firebase Auth is not initialized. Restore firebase-applet-config.json or VITE_FIREBASE_* environment variables."
    );
  }
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  const cred = await signInWithPopup(auth, provider);
  const oauthCred = GoogleAuthProvider.credentialFromResult(cred);
  if (oauthCred?.accessToken) {
    cachedWorkspaceAccessToken = oauthCred.accessToken;
  }
  const mapped = mapFirebaseUser(cred.user);
  if (!mapped) {
    throw new Error("Google sign-in completed without a user profile.");
  }
  void testConnection();
  return mapped;
}

export async function signInWithGoogleWorkspace(): Promise<{
  user: FirebaseUser;
  accessToken: string;
}> {
  if (!auth) {
    throw new Error(
      "Firebase Auth is not initialized. Restore firebase-applet-config.json or VITE_FIREBASE_* environment variables."
    );
  }
  const provider = new GoogleAuthProvider();
  for (const scope of GOOGLE_WORKSPACE_SCOPES) {
    provider.addScope(scope);
  }
  provider.setCustomParameters({ prompt: "select_account" });

  isWorkspaceSigningIn = true;
  try {
    const cred = await signInWithPopup(auth, provider);
    const oauthCred = GoogleAuthProvider.credentialFromResult(cred);
    if (!oauthCred?.accessToken) {
      throw new Error(
        "Google sign-in did not return a Workspace access token. Please allow pop-ups and grant permissions, then try again."
      );
    }
    cachedWorkspaceAccessToken = oauthCred.accessToken;
    const mapped = mapFirebaseUser(cred.user);
    if (!mapped) {
      throw new Error("Google sign-in completed without a user profile.");
    }
    return { user: mapped, accessToken: oauthCred.accessToken };
  } finally {
    isWorkspaceSigningIn = false;
  }
}

export async function signOutFirebase(): Promise<void> {
  cachedWorkspaceAccessToken = null;
  if (!auth) return;
  await signOut(auth);
}

export async function uploadUserStorageBlob(params: {
  uid: string;
  folder: "library" | "knowledge";
  fileId: string;
  fileName: string;
  mimeType: string;
  bytes: Uint8Array;
}): Promise<{ storagePath: string; downloadUrl: string } | null> {
  if (!storage) return null;
  const safeName = params.fileName.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 80) || "asset";
  const storagePath = `users/${params.uid}/${params.folder}/${params.fileId}_${safeName}`;
  const ref = storageRef(storage, storagePath);
  await uploadBytes(ref, params.bytes, {
    contentType: params.mimeType || "application/octet-stream",
  });
  const downloadUrl = await getDownloadURL(ref);
  return { storagePath, downloadUrl };
}

export async function deleteUserStorageFile(storagePath?: string): Promise<void> {
  if (!storage || !storagePath) return;
  try {
    await deleteObject(storageRef(storage, storagePath));
  } catch {
    // Non-fatal if already deleted
  }
}
