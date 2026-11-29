import fs from 'node:fs';
import path from 'node:path';
import type { CategoryId, Expense } from '../src/utils/budget.ts';

interface FirebaseConfigFile {
  projectId: string;
  firestoreDatabaseId: string;
}

const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
const firebaseConfig: FirebaseConfigFile = JSON.parse(
  fs.readFileSync(configPath, 'utf8')
);

const FIRESTORE_BASE = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents`;

interface FirestoreValue {
  stringValue?: string;
  integerValue?: string;
  doubleValue?: number;
  booleanValue?: boolean;
  timestampValue?: string;
}

interface FirestoreDocument {
  name: string;
  fields?: Record<string, FirestoreValue>;
}

function readString(field?: FirestoreValue): string {
  return field?.stringValue ?? '';
}

function readNumber(field?: FirestoreValue): number {
  if (field?.integerValue !== undefined) {
    return Number(field.integerValue);
  }
  if (field?.doubleValue !== undefined) {
    return Math.round(field.doubleValue);
  }
  return 0;
}

function readBoolean(field?: FirestoreValue): boolean {
  return Boolean(field?.booleanValue);
}

function readTimestampMs(field?: FirestoreValue): number | undefined {
  if (!field?.timestampValue) return undefined;
  const parsed = Date.parse(field.timestampValue);
  return Number.isNaN(parsed) ? undefined : parsed;
}

function extractDocId(fullName: string): string {
  const idx = fullName.lastIndexOf('/');
  return idx >= 0 ? fullName.slice(idx + 1) : fullName;
}

export interface ServerUserWalletData {
  profileDisplayName: string | null;
  defaultMonthlyBudget: number;
  budgetsByMonth: Record<string, number>;
  expenses: Expense[];
}

export async function fetchAuthenticatedUserWallet(
  uid: string,
  idToken: string
): Promise<ServerUserWalletData> {
  const headers = {
    Authorization: `Bearer ${idToken}`,
    'Content-Type': 'application/json',
  };

  // 1. Fetch private user profile (/users/{uid})
  const profileRes = await fetch(`${FIRESTORE_BASE}/users/${encodeURIComponent(uid)}`, {
    method: 'GET',
    headers,
  });

  if (!profileRes.ok && profileRes.status !== 404) {
    const errText = await profileRes.text();
    throw new Error(`No fue posible leer el perfil de tu cuenta (${profileRes.status}): ${errText}`);
  }

  let profileDisplayName: string | null = null;
  let defaultMonthlyBudget = 0;

  if (profileRes.ok) {
    const profileDoc = (await profileRes.json()) as FirestoreDocument;
    const fields = profileDoc.fields ?? {};
    const name = readString(fields.displayName).trim();
    profileDisplayName = name ? name : null;
    defaultMonthlyBudget = readNumber(fields.defaultMonthlyBudget);
  }

  // 2. Query budgets (/users/{uid}/budgets where uid == uid)
  const budgetsRes = await fetch(
    `${FIRESTORE_BASE}/users/${encodeURIComponent(uid)}:runQuery`,
    {
      method: 'POST',
      headers,
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: 'budgets' }],
          where: {
            fieldFilter: {
              field: { fieldPath: 'uid' },
              op: 'EQUAL',
              value: { stringValue: uid },
            },
          },
        },
      }),
    }
  );

  if (!budgetsRes.ok) {
    const errText = await budgetsRes.text();
    throw new Error(`No fue posible consultar tus presupuestos (${budgetsRes.status}): ${errText}`);
  }

  const budgetsRows = (await budgetsRes.json()) as Array<{ document?: FirestoreDocument }>;
  const budgetsByMonth: Record<string, number> = {};
  for (const row of budgetsRows) {
    if (!row.document?.fields) continue;
    const fields = row.document.fields;
    const monthKey = readString(fields.monthKey) || extractDocId(row.document.name);
    const amount = readNumber(fields.amount);
    if (monthKey && amount > 0) {
      budgetsByMonth[monthKey] = amount;
    }
  }

  // 3. Query expenses (/users/{uid}/expenses where uid == uid)
  const expensesRes = await fetch(
    `${FIRESTORE_BASE}/users/${encodeURIComponent(uid)}:runQuery`,
    {
      method: 'POST',
      headers,
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: 'expenses' }],
          where: {
            fieldFilter: {
              field: { fieldPath: 'uid' },
              op: 'EQUAL',
              value: { stringValue: uid },
            },
          },
        },
      }),
    }
  );

  if (!expensesRes.ok) {
    const errText = await expensesRes.text();
    throw new Error(`No fue posible consultar tus movimientos (${expensesRes.status}): ${errText}`);
  }

  const expensesRows = (await expensesRes.json()) as Array<{ document?: FirestoreDocument }>;
  const expenses: Expense[] = [];
  for (const row of expensesRows) {
    if (!row.document?.fields) continue;
    const fields = row.document.fields;
    const id = extractDocId(row.document.name);
    expenses.push({
      id,
      title: readString(fields.title),
      amount: readNumber(fields.amount),
      category: (readString(fields.category) || 'compras') as CategoryId,
      date: readString(fields.date),
      createdAt: readTimestampMs(fields.createdAt),
    });
  }

  return {
    profileDisplayName,
    defaultMonthlyBudget,
    budgetsByMonth,
    expenses,
  };
}

export async function commitExpenseToFirestore(params: {
  uid: string;
  idToken: string;
  title: string;
  amount: number;
  category: CategoryId;
  date: string;
}): Promise<Expense> {
  const { uid, idToken, title, amount, category, date } = params;
  const randomSuffix = Math.random().toString(36).slice(2, 8);
  const expenseId = `exp_${Date.now()}_${randomSuffix}`;
  const monthKey = date.slice(0, 7);
  const docName = `projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents/users/${uid}/expenses/${expenseId}`;

  const res = await fetch(`${FIRESTORE_BASE}:commit`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      writes: [
        {
          update: {
            name: docName,
            fields: {
              uid: { stringValue: uid },
              title: { stringValue: title.trim().slice(0, 160) },
              amount: { integerValue: String(Math.round(amount)) },
              category: { stringValue: category },
              date: { stringValue: date },
              monthKey: { stringValue: monthKey },
            },
          },
          updateTransforms: [
            { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
            { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
          ],
          currentDocument: { exists: false },
        },
      ],
    }),
  });

  if (!res.ok) {
    const errBody = await res.text();
    throw new Error(`No fue posible guardar el gasto en la base de datos (${res.status}): ${errBody}`);
  }

  return {
    id: expenseId,
    title: title.trim().slice(0, 160),
    amount: Math.round(amount),
    category,
    date,
    createdAt: Date.now(),
  };
}

export function getFirebaseProjectId(): string {
  return firebaseConfig.projectId;
}

// Keep unused helper reference clean if needed
export { readBoolean };
