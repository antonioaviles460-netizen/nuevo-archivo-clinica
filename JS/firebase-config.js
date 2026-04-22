import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";
import { getStorage } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-storage.js";

const FIREBASE_CONFIG = {
    apiKey:            "AIzaSyD-xxxxxxxxxxxxxxxxxxxxx",   // ← REEMPLAZA
    authDomain:        "alianza-medica.firebaseapp.com",
    projectId:         "alianza-medica",
    storageBucket:     "alianza-medica.appspot.com",
    messagingSenderId: "123456789",
    appId:             "1:123456789:web:abcdef123456"
};

export const app = initializeApp(FIREBASE_CONFIG);
export const db = getFirestore(app);
export const storage = getStorage(app);