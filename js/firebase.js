// js/firebase.js — Firebase 초기화 (로그인 + Firestore)
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import { getAuth } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import { getFirestore } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';

export const firebaseConfig = {
  apiKey: "AIzaSyCz0P7FX5R7ot4pkqNE2JLyFH3id4fDvW8",
  authDomain: "wiki-22437.firebaseapp.com",
  projectId: "wiki-22437",
  storageBucket: "wiki-22437.firebasestorage.app",
  messagingSenderId: "642607645591",
  appId: "1:642607645591:web:b98c519bf572695b8ebad2",
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
