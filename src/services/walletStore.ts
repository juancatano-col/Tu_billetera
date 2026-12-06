import {
  deleteUser,
  EmailAuthProvider,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../firebase';
import {
  MAX_EMAIL_LENGTH,
  normalizeDisplayName,
  sanitizeExpenseTitle,
} from '../utils/authHelpers';
import type { CategoryId, Expense } from '../utils/budget';

export interface UserProfileRecord {
  uid: string;
  email: string;
  displayName: string;
  defaultMonthlyBudget: number;
  onboardingCompleted: boolean;
}

export function subscribeToUserProfile(
  uid: string,
  onData: (profile: UserProfileRecord | null) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const path = `users/${uid}`;
  return onSnapshot(
    doc(db, 'users', uid),
    (snapshot) => {
      if (!snapshot.exists()) {
        onData(null);
        return;
      }
      const data = snapshot.data();
      onData({
        uid: String(data.uid ?? uid),
        email: String(data.email ?? ''),
        displayName: String(data.displayName ?? ''),
        defaultMonthlyBudget: Number(data.defaultMonthlyBudget ?? 0),
        onboardingCompleted: Boolean(data.onboardingCompleted),
      });
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        onError(wrapped);
      }
    }
  );
}

export function subscribeToUserBudgets(
  uid: string,
  onData: (budgetsByMonth: Record<string, number>, docKeys: Set<string>) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const path = `users/${uid}/budgets`;
  const q = query(collection(db, 'users', uid, 'budgets'), where('uid', '==', uid));

  return onSnapshot(
    q,
    (snapshot) => {
      const budgets: Record<string, number> = {};
      const keys = new Set<string>();
      for (const docSnap of snapshot.docs) {
        const data = docSnap.data();
        const monthKey = String(data.monthKey ?? docSnap.id);
        const amount = Number(data.amount);
        if (Number.isFinite(amount) && amount > 0) {
          budgets[monthKey] = Math.round(amount);
          keys.add(docSnap.id);
        }
      }
      onData(budgets, keys);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped);
      }
    }
  );
}

export function subscribeToUserExpenses(
  uid: string,
  onData: (expenses: Expense[]) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const path = `users/${uid}/expenses`;
  const q = query(collection(db, 'users', uid, 'expenses'), where('uid', '==', uid));

  return onSnapshot(
    q,
    (snapshot) => {
      const items: Expense[] = snapshot.docs.map((docSnap) => {
        const data = docSnap.data();
        const createdAtVal = data.createdAt;
        const createdAtMs =
          createdAtVal instanceof Timestamp
            ? createdAtVal.toMillis()
            : typeof createdAtVal === 'number'
              ? createdAtVal
              : undefined;

        return {
          id: docSnap.id,
          title: String(data.title ?? ''),
          amount: Math.round(Number(data.amount ?? 0)),
          category: data.category as CategoryId,
          date: String(data.date ?? ''),
          createdAt: createdAtMs,
        };
      });
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped);
      }
    }
  );
}

export async function completeFirstTimeOnboarding(params: {
  user: User;
  monthlyBudget: number;
  initialMonthKey: string;
}): Promise<void> {
  const { user, monthlyBudget, initialMonthKey } = params;
  const uid = user.uid;
  const safeBudget = Math.max(1, Math.min(100_000_000, Math.round(monthlyBudget)));
  const safeEmail = (user.email ?? '').slice(0, MAX_EMAIL_LENGTH);
  const safeName = normalizeDisplayName(user.displayName, user.email);

  const path = `users/${uid}`;
  try {
    const batch = writeBatch(db);
    const nowTs = serverTimestamp();

    batch.set(doc(db, 'users', uid), {
      uid,
      email: safeEmail,
      displayName: safeName,
      defaultMonthlyBudget: safeBudget,
      onboardingCompleted: true,
      createdAt: nowTs,
      updatedAt: nowTs,
    });

    batch.set(doc(db, 'users', uid, 'budgets', initialMonthKey), {
      uid,
      monthKey: initialMonthKey,
      amount: safeBudget,
      updatedAt: nowTs,
    });

    batch.set(doc(db, 'users', uid, 'settings', 'app_config'), {
      uid,
      monthlyBudget: safeBudget,
      updatedAt: nowTs,
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveMonthlyBudget(params: {
  uid: string;
  monthKey: string;
  amount: number;
  hasExistingBudgetDoc: boolean;
}): Promise<void> {
  const { uid, monthKey, amount, hasExistingBudgetDoc } = params;
  const safeAmount = Math.max(1, Math.min(100_000_000, Math.round(amount)));
  const path = `users/${uid}/budgets/${monthKey}`;
  const ref = doc(db, 'users', uid, 'budgets', monthKey);
  const appConfigRef = doc(db, 'users', uid, 'settings', 'app_config');

  try {
    const batch = writeBatch(db);
    if (hasExistingBudgetDoc) {
      batch.update(ref, {
        amount: safeAmount,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(ref, {
        uid,
        monthKey,
        amount: safeAmount,
        updatedAt: serverTimestamp(),
      });
    }
    batch.set(
      appConfigRef,
      {
        uid,
        monthlyBudget: safeAmount,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
    await batch.commit();
  } catch (error) {
    handleFirestoreError(
      error,
      hasExistingBudgetDoc ? OperationType.UPDATE : OperationType.CREATE,
      path
    );
  }
}

export async function createExpenseRecord(params: {
  uid: string;
  draft: Omit<Expense, 'id'>;
}): Promise<string> {
  const { uid, draft } = params;
  const randomSuffix = Math.random().toString(36).slice(2, 8);
  const expenseId = `exp_${Date.now()}_${randomSuffix}`;
  const safeTitle = sanitizeExpenseTitle(draft.title);
  const safeAmount = Math.max(1, Math.min(100_000_000, Math.round(draft.amount)));
  const monthKey = draft.date.slice(0, 7);
  const path = `users/${uid}/expenses/${expenseId}`;

  try {
    await setDoc(doc(db, 'users', uid, 'expenses', expenseId), {
      uid,
      title: safeTitle,
      amount: safeAmount,
      category: draft.category,
      date: draft.date,
      monthKey,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return expenseId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateExpenseRecord(params: {
  uid: string;
  expenseId: string;
  draft: Omit<Expense, 'id'>;
}): Promise<void> {
  const { uid, expenseId, draft } = params;
  const safeTitle = sanitizeExpenseTitle(draft.title);
  const safeAmount = Math.max(1, Math.min(100_000_000, Math.round(draft.amount)));
  const monthKey = draft.date.slice(0, 7);
  const path = `users/${uid}/expenses/${expenseId}`;

  try {
    await updateDoc(doc(db, 'users', uid, 'expenses', expenseId), {
      title: safeTitle,
      amount: safeAmount,
      category: draft.category,
      date: draft.date,
      monthKey,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteExpenseRecord(params: {
  uid: string;
  expenseId: string;
}): Promise<void> {
  const { uid, expenseId } = params;
  const path = `users/${uid}/expenses/${expenseId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'expenses', expenseId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function deleteEntireAccountDataAndUser(params: {
  user: User;
  passwordForReauth?: string;
}): Promise<void> {
  const { user, passwordForReauth } = params;
  const uid = user.uid;
  const hasPasswordProvider = user.providerData.some(
    (provider) => provider.providerId === 'password'
  );
  const hasGoogleProvider = user.providerData.some(
    (provider) => provider.providerId === 'google.com'
  );

  // Re-authenticate BEFORE wiping Firestore so auth/requires-recent-login never leaves an empty half-deleted account
  if (hasPasswordProvider && passwordForReauth !== undefined) {
    if (!user.email) {
      throw new Error('No encontramos un correo asociado a esta cuenta.');
    }
    const credential = EmailAuthProvider.credential(user.email, passwordForReauth);
    await reauthenticateWithCredential(user, credential);
  } else if (hasGoogleProvider) {
    const lastSignInMs = user.metadata.lastSignInTime
      ? Date.parse(user.metadata.lastSignInTime)
      : 0;
    const sessionAgeMs = Date.now() - lastSignInMs;
    const isStaleSession =
      !lastSignInMs ||
      !Number.isFinite(sessionAgeMs) ||
      sessionAgeMs < -5_000 ||
      sessionAgeMs > 60 * 1000;
    if (isStaleSession) {
      await reauthenticateWithPopup(user, googleProvider);
    }
  }

  // Delete all subcollection documents (expenses + budgets) and profile document
  const expensesPath = `users/${uid}/expenses`;
  const budgetsPath = `users/${uid}/budgets`;
  let expensesSnapshot;
  let budgetsSnapshot;

  try {
    expensesSnapshot = await getDocs(
      query(collection(db, 'users', uid, 'expenses'), where('uid', '==', uid))
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, expensesPath);
  }

  try {
    budgetsSnapshot = await getDocs(
      query(collection(db, 'users', uid, 'budgets'), where('uid', '==', uid))
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, budgetsPath);
  }

  const allDocRefs = [
    ...expensesSnapshot.docs.map((d) => d.ref),
    ...budgetsSnapshot.docs.map((d) => d.ref),
    doc(db, 'users', uid),
  ];

  const CHUNK_SIZE = 450;
  try {
    for (let i = 0; i < allDocRefs.length; i += CHUNK_SIZE) {
      const batch = writeBatch(db);
      for (const ref of allDocRefs.slice(i, i + CHUNK_SIZE)) {
        batch.delete(ref);
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `users/${uid}`);
  }

  // Delete Firebase Auth user record
  try {
    await deleteUser(user);
  } catch (error: unknown) {
    const code =
      typeof error === 'object' && error !== null && 'code' in error
        ? String((error as { code?: unknown }).code)
        : '';
    if (code === 'auth/requires-recent-login' && hasGoogleProvider) {
      await reauthenticateWithPopup(user, googleProvider);
      await deleteUser(user);
    } else {
      throw error;
    }
  }

  // Force complete sign-out and ensure Firebase Auth clears persisted credentials before redirecting
  try {
    await signOut(auth);
  } catch {
    // Auth user was already deleted
  }
  await auth.authStateReady();
  if (auth.currentUser) {
    await new Promise<void>((resolve) => {
      const timeoutId = window.setTimeout(() => {
        unsubscribe();
        resolve();
      }, 2000);
      const unsubscribe = auth.onAuthStateChanged((nextUser) => {
        if (!nextUser) {
          window.clearTimeout(timeoutId);
          unsubscribe();
          resolve();
        }
      });
    });
  }
}
