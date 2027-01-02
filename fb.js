// Firebase بالنسخة الحديثة: الدخول من غير تحميل نافذة Google المنبثقة (كانت بتأخر على الموبايل)
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js';
import { initializeAuth, indexedDBLocalPersistence, browserLocalPersistence, onAuthStateChanged, signInWithEmailAndPassword } from 'https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js';
import * as F from 'https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js';

let app, auth, db;
const snapshot = (s) => ({ exists: s.exists(), data: () => s.data(), metadata: s.metadata });
const docRef = (ref) => ({
  ref,
  get firestore() { return store; },
  get: (opts) => F.getDoc(ref, opts).then(snapshot),
  set: (data, opts) => F.setDoc(ref, data, opts || {}),
  collection: (name) => colRef(F.collection(ref, name)),
  onSnapshot: (opts, next, error) => F.onSnapshot(ref, opts, (s) => next(snapshot(s)), error)
});
const colRef = (ref) => ({
  doc: (id) => docRef(F.doc(ref, id)),
  onSnapshot: (next, error) => F.onSnapshot(ref, next, error)
});
const store = {
  enablePersistence: async () => {},
  collection: (name) => colRef(F.collection(db, name)),
  batch: () => {
    const b = F.writeBatch(db);
    return {
      update: (d, data) => b.update(d.ref, data),
      set: (d, data, opts) => b.set(d.ref, data, opts || {}),
      commit: () => b.commit()
    };
  },
  runTransaction: (fn) => F.runTransaction(db, (tx) => fn({
    get: async (d) => snapshot(await tx.get(d.ref)),
    set: (d, data, opts) => tx.set(d.ref, data, opts || {})
  }))
};

window.firebase = {
  apps: [],
  initializeApp(config) {
    app = initializeApp(config);
    auth = initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence] });
    try {
      db = F.initializeFirestore(app, { localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }) });
    } catch (e) { db = F.getFirestore(app); }
    this.apps.push(app);
  },
  firestore: Object.assign(() => store, {
    FieldValue: { increment: F.increment, delete: F.deleteField, arrayUnion: F.arrayUnion, arrayRemove: F.arrayRemove }
  }),
  auth: () => ({
    get currentUser() { return auth && auth.currentUser ? { email: auth.currentUser.email, uid: auth.currentUser.uid } : null; },
    onAuthStateChanged: (cb) => onAuthStateChanged(auth, cb),
    signInWithEmailAndPassword: (email, pass) => signInWithEmailAndPassword(auth, email, pass)
  })
};
if (window.startSync) window.startSync();
