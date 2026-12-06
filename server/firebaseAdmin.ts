import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { getFirebaseProjectId } from './firestoreRest.ts';

const projectId = getFirebaseProjectId();
const firestoreDatabaseId = process.env.FIRESTORE_DATABASE_ID || 'ai-studio-tubilletera-ca157f32-3da3-4797-923d-515dae9a7903';

const adminApp = getApps().length
  ? getApp()
  : initializeApp({
      projectId,
    });

export const adminAuth = getAuth(adminApp);
export const adminDb = getFirestore(adminApp, firestoreDatabaseId);
