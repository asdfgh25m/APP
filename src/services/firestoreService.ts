import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db } from '../firebase';
import type {
  SavedRainRecord,
  ThemeMode,
  UnitSystem,
  UserProfile,
} from '../types/weather';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

function clamp(val: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(val)) return fallback;
  return Math.min(max, Math.max(min, val));
}

function cleanStr(val: string | undefined | null, maxLen: number, fallback = ''): string {
  const trimmed = (val ?? '').trim();
  if (!trimmed) return fallback;
  return trimmed.slice(0, maxLen);
}

function maskPhone(phone: string): string {
  if (phone.length <= 4) return 'Mobile User';
  return `Mobile ••••${phone.slice(-4)}`;
}

export async function ensureUserProfile(
  user: User,
  defaultUnits: UnitSystem,
  defaultTheme: ThemeMode
): Promise<UserProfile> {
  const userPath = `users/${user.uid}`;
  const userRef = doc(db, 'users', user.uid);
  const contactRef = doc(db, 'users', user.uid, 'private', 'contact');

  try {
    const snap = await getDoc(userRef);
    const provider: 'google' | 'phone' = user.providerData.some(
      (p) => p.providerId === 'phone'
    )
      ? 'phone'
      : 'google';

    if (snap.exists()) {
      const data = snap.data();
      // Keep private contact synchronized if needed
      try {
        const contactSnap = await getDoc(contactRef);
        if (!contactSnap.exists()) {
          await setDoc(contactRef, {
            uid: user.uid,
            email: cleanStr(user.email, 200, ''),
            phoneNumber: cleanStr(user.phoneNumber, 32, ''),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (contactErr) {
        handleFirestoreError(
          contactErr,
          OperationType.WRITE,
          `${userPath}/private/contact`
        );
      }

      return {
        uid: user.uid,
        displayName: String(data.displayName || 'Weather Member'),
        authProvider: data.authProvider === 'phone' ? 'phone' : 'google',
        preferredUnits: data.preferredUnits === 'IMPERIAL' ? 'IMPERIAL' : 'METRIC',
        preferredTheme: data.preferredTheme === 'dark' ? 'dark' : 'light',
      };
    }

    const displayName = cleanStr(
      user.displayName ||
        (user.phoneNumber ? maskPhone(user.phoneNumber) : user.email?.split('@')[0]),
      100,
      'Weather Member'
    );

    const profilePayload = {
      uid: user.uid,
      displayName,
      authProvider: provider,
      preferredUnits: defaultUnits,
      preferredTheme: defaultTheme,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    const contactPayload = {
      uid: user.uid,
      email: cleanStr(user.email, 200, ''),
      phoneNumber: cleanStr(user.phoneNumber, 32, ''),
      updatedAt: serverTimestamp(),
    };

    // Create parent profile first so parentUserExists(userId) holds for subcollection
    await setDoc(userRef, profilePayload);
    await setDoc(contactRef, contactPayload);

    return {
      uid: user.uid,
      displayName,
      authProvider: provider,
      preferredUnits: defaultUnits,
      preferredTheme: defaultTheme,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }
}

export async function updateUserPreferences(
  uid: string,
  preferredUnits: UnitSystem,
  preferredTheme: ThemeMode
): Promise<void> {
  const userPath = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      preferredUnits,
      preferredTheme,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }
}

export interface CreateRainRecordInput {
  regionLabel: string;
  latitude: number;
  longitude: number;
  sourceType: 'regional-api' | 'bluetooth-sensor' | 'combined';
  conditionText: string;
  rainProbabilityPct: number;
  rainfallMm: number;
  temperatureC: number;
  humidityPct: number;
  pressureHpa: number;
  sensorDeviceName: string;
  notes: string;
}

export async function saveRainRecord(
  uid: string,
  input: CreateRainRecordInput
): Promise<string> {
  const recordId = `rec_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const path = `users/${uid}/rainRecords/${recordId}`;

  const payload = {
    id: recordId,
    uid,
    regionLabel: cleanStr(input.regionLabel, 160, 'Selected Region'),
    latitude: Number(clamp(input.latitude, -90, 90, 0).toFixed(5)),
    longitude: Number(clamp(input.longitude, -180, 180, 0).toFixed(5)),
    sourceType: input.sourceType,
    conditionText: cleanStr(input.conditionText, 120, 'Observed'),
    rainProbabilityPct: Math.round(clamp(input.rainProbabilityPct, 0, 100, 0)),
    rainfallMm: Number(clamp(input.rainfallMm, 0, 2000, 0).toFixed(2)),
    temperatureC: Number(clamp(input.temperatureC, -90, 70, 15).toFixed(2)),
    humidityPct: Number(clamp(input.humidityPct, 0, 100, 50).toFixed(1)),
    pressureHpa: Number(clamp(input.pressureHpa, 800, 1150, 1013).toFixed(2)),
    sensorDeviceName: cleanStr(input.sensorDeviceName, 100, ''),
    notes: cleanStr(input.notes, 280, ''),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'users', uid, 'rainRecords', recordId), payload);
    return recordId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateRainRecordNotes(
  uid: string,
  recordId: string,
  notes: string
): Promise<void> {
  const path = `users/${uid}/rainRecords/${recordId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'rainRecords', recordId), {
      notes: cleanStr(notes, 280, ''),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteRainRecord(
  uid: string,
  recordId: string
): Promise<void> {
  const path = `users/${uid}/rainRecords/${recordId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'rainRecords', recordId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeToRainRecords(
  uid: string,
  onRecords: (records: SavedRainRecord[]) => void,
  onError: (err: Error) => void
): () => void {
  const colPath = `users/${uid}/rainRecords`;
  const q = query(
    collection(db, 'users', uid, 'rainRecords'),
    where('uid', '==', uid),
    orderBy('createdAt', 'desc'),
    limit(60)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: SavedRainRecord[] = snapshot.docs.map((d) => {
        const data = d.data();
        const createdAtTs = data.createdAt instanceof Timestamp ? data.createdAt.toMillis() : Date.now();
        const updatedAtTs = data.updatedAt instanceof Timestamp ? data.updatedAt.toMillis() : createdAtTs;
        return {
          id: String(data.id || d.id),
          uid: String(data.uid || uid),
          regionLabel: String(data.regionLabel || 'Unknown Region'),
          latitude: Number(data.latitude ?? 0),
          longitude: Number(data.longitude ?? 0),
          sourceType:
            data.sourceType === 'bluetooth-sensor' || data.sourceType === 'combined'
              ? data.sourceType
              : 'regional-api',
          conditionText: String(data.conditionText || 'Observed'),
          rainProbabilityPct: Number(data.rainProbabilityPct ?? 0),
          rainfallMm: Number(data.rainfallMm ?? 0),
          temperatureC: Number(data.temperatureC ?? 0),
          humidityPct: Number(data.humidityPct ?? 0),
          pressureHpa: Number(data.pressureHpa ?? 1013),
          sensorDeviceName: String(data.sensorDeviceName || ''),
          notes: String(data.notes || ''),
          createdAtMs: createdAtTs,
          updatedAtMs: updatedAtTs,
        };
      });
      onRecords(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, colPath);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

// Re-export writeBatch unused guard if needed later
export { writeBatch };
