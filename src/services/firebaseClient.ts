import { initializeApp, type FirebaseApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  signInWithEmailAndPassword,
  signOut,
  type Auth,
} from 'firebase/auth';
import {
  addDoc,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  updateDoc,
  where,
  type Firestore,
} from 'firebase/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { getMessaging, getToken, isSupported } from 'firebase/messaging';
import type {
  AIExtractedTask,
  ActivityItem,
  AppNotification,
  Household,
  HouseholdSnapshot,
  ReminderPreferences,
  Task,
  UserProfile,
} from '../types/nestly';
import type { CreateTaskPayload, NestlyClient, UpdateTaskPayload } from './localClient';

const DEFAULT_PREFS: ReminderPreferences = {
  enabled: true,
  leadMinutes: 30,
  notifyOnAssignment: true,
  notifyOnCompletion: true,
  notifyOnOverdue: true,
  browserPushEnabled: true,
};

export function isFirebaseConfigured(): boolean {
  return Boolean(
    import.meta.env.VITE_FIREBASE_API_KEY && import.meta.env.VITE_FIREBASE_PROJECT_ID,
  );
}

let cachedApp: FirebaseApp | null = null;
let cachedAuth: Auth | null = null;
let cachedDb: Firestore | null = null;

function ensureFirebase() {
  if (!cachedApp) {
    cachedApp = initializeApp({
      apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
      authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
      projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
      storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
      messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
      appId: import.meta.env.VITE_FIREBASE_APP_ID,
    });
    cachedAuth = getAuth(cachedApp);
    cachedDb = getFirestore(cachedApp);
  }
  return { app: cachedApp, auth: cachedAuth!, db: cachedDb! };
}

function generateInviteCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export const firebaseClient: NestlyClient = {
  mode: 'firebase',

  hasSession() {
    if (!isFirebaseConfigured()) return false;
    return Boolean(ensureFirebase().auth.currentUser);
  },

  async getSnapshot(): Promise<HouseholdSnapshot> {
    const { auth, db } = ensureFirebase();
    const current = auth.currentUser;
    if (!current) throw new Error('Not signed in');

    const userSnap = await getDoc(doc(db, 'users', current.uid));
    const user = userSnap.data() as UserProfile;
    let household: Household | null = null;
    let members: UserProfile[] = [user];
    let tasks: Task[] = [];
    let activity: ActivityItem[] = [];

    if (user.householdId) {
      const hhSnap = await getDoc(doc(db, 'households', user.householdId));
      if (hhSnap.exists()) {
        household = hhSnap.data() as Household;
        const memSnap = await getDocs(
          query(collection(db, 'users'), where('householdId', '==', user.householdId)),
        );
        members = memSnap.docs.map((d) => d.data() as UserProfile);

        const taskSnap = await getDocs(
          query(
            collection(db, 'tasks'),
            where('householdId', '==', user.householdId),
            orderBy('createdAt', 'desc'),
          ),
        );
        tasks = taskSnap.docs.map((d) => d.data() as Task);

        const actSnap = await getDocs(
          query(
            collection(db, 'activity'),
            where('householdId', '==', user.householdId),
            orderBy('timestamp', 'desc'),
          ),
        );
        activity = actSnap.docs.map((d) => d.data() as ActivityItem);
      }
    }

    const notifSnap = await getDocs(
      query(
        collection(db, 'notifications'),
        where('userId', '==', current.uid),
        orderBy('scheduledAt', 'desc'),
      ),
    );
    const notifications = notifSnap.docs.map((d) => d.data() as AppNotification);

    return {
      user,
      household,
      members,
      tasks,
      notifications,
      activity,
      capabilities: {
        mode: 'firebase',
        geminiConfigured: true,
        schedulerActive: true,
      },
    };
  },

  subscribe(onUpdate) {
    const { auth, db } = ensureFirebase();
    const uid = auth.currentUser?.uid;
    if (!uid) return () => {};

    let unsubTasks: (() => void) | undefined;
    let unsubActivity: (() => void) | undefined;
    let unsubNotifs: (() => void) | undefined;
    let activeHouseholdId: string | null = null;

    const refresh = () => {
      firebaseClient.getSnapshot().then(onUpdate).catch(() => {});
    };

    const unsubUser = onSnapshot(doc(db, 'users', uid), (snap) => {
      const data = snap.data() as UserProfile | undefined;
      if (data?.householdId && data.householdId !== activeHouseholdId) {
        activeHouseholdId = data.householdId;
        unsubTasks?.();
        unsubActivity?.();
        unsubTasks = onSnapshot(
          query(collection(db, 'tasks'), where('householdId', '==', activeHouseholdId)),
          refresh,
        );
        unsubActivity = onSnapshot(
          query(collection(db, 'activity'), where('householdId', '==', activeHouseholdId)),
          refresh,
        );
      }
      refresh();
    });

    unsubNotifs = onSnapshot(
      query(collection(db, 'notifications'), where('userId', '==', uid)),
      refresh,
    );

    return () => {
      unsubUser();
      unsubTasks?.();
      unsubActivity?.();
      unsubNotifs?.();
    };
  },

  async signup({ name, email, password, timezone }) {
    const { auth, db } = ensureFirebase();
    const cred = await createUserWithEmailAndPassword(auth, email, password);
    const profile: UserProfile = {
      userId: cred.user.uid,
      name,
      email,
      avatarColor: '#244C3A',
      householdId: null,
      timezone,
      onboardingCompleted: false,
      reminderPreferences: DEFAULT_PREFS,
      createdAt: new Date().toISOString(),
    };
    await setDoc(doc(db, 'users', cred.user.uid), profile);
    return firebaseClient.getSnapshot();
  },

  async login({ email, password }) {
    const { auth } = ensureFirebase();
    await signInWithEmailAndPassword(auth, email, password);
    return firebaseClient.getSnapshot();
  },

  async demoLogin() {
    throw new Error('Demo quick-login is available in Local Server mode.');
  },

  async resetDemo() {
    throw new Error('Demo reset is available in Local Server mode.');
  },

  async logout() {
    const { auth } = ensureFirebase();
    await signOut(auth);
  },

  async updateProfile(patch) {
    const { auth, db } = ensureFirebase();
    const uid = auth.currentUser?.uid;
    if (!uid) throw new Error('Not signed in');
    await updateDoc(doc(db, 'users', uid), patch);
    return firebaseClient.getSnapshot();
  },

  async createHousehold({ householdName, groupType = 'couple' }) {
    const { auth, db } = ensureFirebase();
    const uid = auth.currentUser?.uid;
    if (!uid) throw new Error('Not signed in');
    const ref = doc(collection(db, 'households'));
    const household: Household = {
      householdId: ref.id,
      householdName,
      createdBy: uid,
      members: [uid],
      inviteCode: generateInviteCode(),
      groupType,
      createdAt: new Date().toISOString(),
    };
    await setDoc(ref, household);
    await updateDoc(doc(db, 'users', uid), { householdId: ref.id, onboardingCompleted: true });
    return firebaseClient.getSnapshot();
  },

  async joinHousehold(inviteCode) {
    const { auth, db } = ensureFirebase();
    const uid = auth.currentUser?.uid;
    if (!uid) throw new Error('Not signed in');
    const q = query(
      collection(db, 'households'),
      where('inviteCode', '==', inviteCode.trim().toUpperCase()),
    );
    const snap = await getDocs(q);
    if (snap.empty) throw new Error('Invalid invite code');
    const hhDoc = snap.docs[0];
    await updateDoc(hhDoc.ref, { members: arrayUnion(uid) });
    await updateDoc(doc(db, 'users', uid), { householdId: hhDoc.id, onboardingCompleted: true });
    return firebaseClient.getSnapshot();
  },

  async extractTask(message, timezone) {
    const { app } = ensureFirebase();
    const fn = httpsCallable<{ message: string; timezone: string }, AIExtractedTask>(
      getFunctions(app),
      'extractTaskWithGemini',
    );
    const res = await fn({ message, timezone });
    return res.data;
  },

  async createTask(payload: CreateTaskPayload) {
    const { auth, db } = ensureFirebase();
    const uid = auth.currentUser?.uid;
    if (!uid) throw new Error('Not signed in');
    const snap = await firebaseClient.getSnapshot();
    if (!snap.household) throw new Error('No household');

    const ref = doc(collection(db, 'tasks'));
    const now = new Date().toISOString();
    const task: Task = {
      taskId: ref.id,
      householdId: snap.household.householdId,
      title: payload.title,
      description: payload.description,
      assignedTo: payload.assignedTo,
      createdBy: uid,
      dueDate: payload.dueDate,
      dueTime: payload.dueTime,
      timeLabel: payload.timeLabel ?? null,
      priority: payload.priority,
      category: payload.category,
      status: 'pending',
      recurrence: payload.recurrence,
      subtasks: payload.subtasks ?? [],
      sourceMessage: payload.sourceMessage,
      createdAt: now,
      updatedAt: now,
      completedAt: null,
      completedBy: null,
    };
    await setDoc(ref, task);
    await addDoc(collection(db, 'activity'), {
      activityId: crypto.randomUUID(),
      householdId: snap.household.householdId,
      userId: uid,
      taskId: ref.id,
      action: `${snap.user.name} created "${task.title}"`,
      timestamp: now,
    });
    return { task, snapshot: await firebaseClient.getSnapshot() };
  },

  async updateTask(taskId: string, patch: UpdateTaskPayload) {
    const { auth, db } = ensureFirebase();
    const uid = auth.currentUser?.uid;
    if (!uid) throw new Error('Not signed in');
    const now = new Date().toISOString();
    const fullPatch: Record<string, unknown> = { ...patch, updatedAt: now };
    if (patch.status === 'completed') {
      fullPatch.completedAt = now;
      fullPatch.completedBy = uid;
    }
    await updateDoc(doc(db, 'tasks', taskId), fullPatch);
    const updatedSnap = await getDoc(doc(db, 'tasks', taskId));
    return {
      task: updatedSnap.data() as Task,
      snapshot: await firebaseClient.getSnapshot(),
    };
  },

  async deleteTask(taskId: string) {
    const { db } = ensureFirebase();
    await deleteDoc(doc(db, 'tasks', taskId));
    return firebaseClient.getSnapshot();
  },

  async nudgeTask(taskId: string) {
    const { auth, db } = ensureFirebase();
    const uid = auth.currentUser?.uid;
    if (!uid) throw new Error('Not signed in');
    await updateDoc(doc(db, 'tasks', taskId), { lastNudgedAt: new Date().toISOString() });
    return firebaseClient.getSnapshot();
  },

  async markNotificationRead(notificationId: string) {
    const { db } = ensureFirebase();
    await updateDoc(doc(db, 'notifications', notificationId), { read: true });
    return firebaseClient.getSnapshot();
  },

  async markAllNotificationsRead() {
    const { auth, db } = ensureFirebase();
    const uid = auth.currentUser?.uid;
    if (!uid) throw new Error('Not signed in');
    const snap = await getDocs(
      query(collection(db, 'notifications'), where('userId', '==', uid), where('read', '==', false)),
    );
    await Promise.all(snap.docs.map((d) => updateDoc(d.ref, { read: true })));
    return firebaseClient.getSnapshot();
  },

  async registerPushToken() {
    const { app, auth, db } = ensureFirebase();
    const uid = auth.currentUser?.uid;
    if (!uid || !(await isSupported())) return;
    const messaging = getMessaging(app);
    const vapidKey = import.meta.env.VITE_FIREBASE_VAPID_KEY;
    const token = await getToken(messaging, vapidKey ? { vapidKey } : undefined);
    if (token) {
      await setDoc(doc(db, 'users', uid, 'fcmTokens', token), {
        token,
        updatedAt: new Date().toISOString(),
      });
    }
  },
};
