import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Timestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { CATEGORIES, type CategoryId, type Expense } from '../utils/budget';

const EXPENSES_COLLECTION = 'expenses';
const MONTHS_COLLECTION = 'months';

const VALID_CATEGORIES = new Set<CategoryId>(Object.keys(CATEGORIES) as CategoryId[]);

function toMillis(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (value && typeof value === 'object' && 'toMillis' in value) {
    const fn = (value as Timestamp).toMillis;
    if (typeof fn === 'function') {
      return fn.call(value);
    }
  }
  return undefined;
}

function sanitizeExpensePayload(draft: Omit<Expense, 'id'>, monthKey: string) {
  const title = draft.title.trim().slice(0, 80);
  const amount = Math.min(100_000_000, Math.max(1, Math.round(draft.amount)));
  const category: CategoryId = VALID_CATEGORIES.has(draft.category)
    ? draft.category
    : 'compras';
  const date = /^\d{4}-\d{2}-\d{2}$/.test(draft.date)
    ? draft.date
    : `${monthKey}-01`;
  const normalizedMonthKey = /^\d{4}-\d{2}$/.test(monthKey) ? monthKey : date.slice(0, 7);

  return {
    title,
    amount,
    category,
    date,
    monthKey: normalizedMonthKey,
  };
}

export function subscribeToExpenses(
  onData: (expenses: Expense[]) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  const q = query(collection(db, EXPENSES_COLLECTION), limit(500));

  return onSnapshot(
    q,
    (snapshot) => {
      const items: Expense[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data();
        const category = VALID_CATEGORIES.has(data.category as CategoryId)
          ? (data.category as CategoryId)
          : 'compras';

        items.push({
          id: docSnap.id,
          title: typeof data.title === 'string' ? data.title : '',
          amount: typeof data.amount === 'number' ? data.amount : 0,
          category,
          date: typeof data.date === 'string' ? data.date : '',
          monthKey: typeof data.monthKey === 'string' ? data.monthKey : undefined,
          createdAt: toMillis(data.createdAt),
        });
      });
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, EXPENSES_COLLECTION);
      } catch (wrappedError) {
        if (onError && wrappedError instanceof Error) {
          onError(wrappedError);
          return;
        }
        throw wrappedError;
      }
    }
  );
}

export function subscribeToMonthBudgets(
  onData: (budgets: Record<string, number>) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  const q = query(collection(db, MONTHS_COLLECTION), limit(50));

  return onSnapshot(
    q,
    (snapshot) => {
      const nextBudgets: Record<string, number> = {};
      snapshot.forEach((docSnap) => {
        const data = docSnap.data();
        if (typeof data.budget === 'number' && data.budget > 0) {
          nextBudgets[docSnap.id] = Math.round(data.budget);
        }
      });
      onData(nextBudgets);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, MONTHS_COLLECTION);
      } catch (wrappedError) {
        if (onError && wrappedError instanceof Error) {
          onError(wrappedError);
          return;
        }
        throw wrappedError;
      }
    }
  );
}

export async function createExpenseInDb(
  draft: Omit<Expense, 'id'>,
  monthKey: string
): Promise<Expense> {
  const docRef = doc(collection(db, EXPENSES_COLLECTION));
  const payload = sanitizeExpensePayload(draft, monthKey);
  const path = `${EXPENSES_COLLECTION}/${docRef.id}`;

  try {
    await setDoc(docRef, {
      ...payload,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    return {
      id: docRef.id,
      ...payload,
      createdAt: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateExpenseInDb(
  expenseId: string,
  draft: Omit<Expense, 'id'>,
  monthKey: string
): Promise<Expense> {
  const docRef = doc(db, EXPENSES_COLLECTION, expenseId);
  const payload = sanitizeExpensePayload(draft, monthKey);
  const path = `${EXPENSES_COLLECTION}/${expenseId}`;

  try {
    await updateDoc(docRef, {
      ...payload,
      updatedAt: serverTimestamp(),
    });

    return {
      id: expenseId,
      ...payload,
      createdAt: draft.createdAt,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteExpenseInDb(expenseId: string): Promise<void> {
  const docRef = doc(db, EXPENSES_COLLECTION, expenseId);
  const path = `${EXPENSES_COLLECTION}/${expenseId}`;

  try {
    await deleteDoc(docRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveMonthBudgetInDb(
  monthKey: string,
  budget: number
): Promise<void> {
  const safeBudget = Math.min(100_000_000, Math.max(1, Math.round(budget)));
  const normalizedMonthKey = /^\d{4}-\d{2}$/.test(monthKey) ? monthKey : '2026-11';
  const docRef = doc(db, MONTHS_COLLECTION, normalizedMonthKey);
  const path = `${MONTHS_COLLECTION}/${normalizedMonthKey}`;

  try {
    await setDoc(docRef, {
      monthKey: normalizedMonthKey,
      budget: safeBudget,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
