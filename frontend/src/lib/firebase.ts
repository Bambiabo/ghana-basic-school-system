import { getApp, getApps, initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from "firebase/firestore";

const firebaseConfig = {
  apiKey: "AIzaSyAl7Zmz8acncA76ODJk9Zkmv7FEDaEzEYo",
  authDomain: "ghana-basic-school-3f56b.firebaseapp.com",
  projectId: "ghana-basic-school-3f56b",
  storageBucket: "ghana-basic-school-3f56b.firebasestorage.app",
  messagingSenderId: "616325271573",
  appId: "1:616325271573:web:ba9f0776edbd49bdd87e1c",
  measurementId: "G-EM2LS35KS9"
};

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);

function createDb(): Firestore {
  if (typeof window === "undefined") return getFirestore(app);
  try {
    return initializeFirestore(app, {
      localCache: persistentLocalCache({
        tabManager: persistentMultipleTabManager(),
      }),
    });
  } catch {
    return getFirestore(app);
  }
}

export const db = createDb();
