// Drop-in replacement for the parts of "firebase/auth" the app uses.
// Accounts and the signed-in user live in the same localStorage sandbox.
import { commit, getState, subscribe } from "./store";

const LATENCY = 150;

const authError = (code, message) => Object.assign(new Error(message || code), { code });
const later = (fn) => new Promise((res, rej) => setTimeout(() => { try { res(fn()); } catch (e) { rej(e); } }, LATENCY));

const toUser = (acct) =>
  acct && {
    uid: acct.uid,
    email: acct.email,
    displayName: acct.displayName || null,
    photoURL: acct.photoURL || null,
  };

const accounts = () => getState().auth.accounts;
const currentAccount = () => {
  const uid = getState().auth.currentUid;
  return uid ? Object.values(accounts()).find((a) => a.uid === uid) : null;
};

export const auth = {
  get currentUser() { return toUser(currentAccount()); },
};

export const getAuth = () => auth;

export const onAuthStateChanged = (_auth, cb) => {
  let last;
  let active = true;
  const emit = () => {
    if (!active) return;
    const uid = getState().auth.currentUid || null;
    if (uid === last) return;
    last = uid;
    cb(toUser(currentAccount()));
  };
  const timer = setTimeout(emit, LATENCY);
  const unsub = subscribe(emit);
  return () => { active = false; clearTimeout(timer); unsub(); };
};

const key = (email) => String(email || "").trim().toLowerCase();

export const signInWithEmailAndPassword = (_auth, email, password) =>
  later(() => {
    const acct = accounts()[key(email)];
    if (!acct || acct.password !== password) throw authError("auth/invalid-credential", "Incorrect email or password.");
    getState().auth.currentUid = acct.uid;
    commit();
    return { user: toUser(acct) };
  });

export const createUserWithEmailAndPassword = (_auth, email, password) =>
  later(() => {
    const k = key(email);
    if (!k) throw authError("auth/invalid-email", "Invalid email.");
    if (accounts()[k]) throw authError("auth/email-already-in-use", "This email is already registered.");
    if (String(password).length < 6) throw authError("auth/weak-password", "Password should be at least 6 characters.");
    const uid = "demo_" + Math.random().toString(36).slice(2, 12);
    const acct = { uid, email: k, password };
    accounts()[k] = acct;
    getState().auth.currentUid = uid;
    commit();
    return { user: toUser(acct) };
  });

export const signOut = () => later(() => { getState().auth.currentUid = null; commit(); });

export const updateProfile = (user, profile) =>
  later(() => {
    const acct = Object.values(accounts()).find((a) => a.uid === user?.uid);
    if (acct) { Object.assign(acct, profile); commit(); }
  });

export const updatePassword = (user, password) =>
  later(() => {
    const acct = Object.values(accounts()).find((a) => a.uid === user?.uid);
    if (!acct) throw authError("auth/user-not-found");
    acct.password = password;
    commit();
  });

export const reauthenticateWithCredential = () => later(() => undefined);
export const sendPasswordResetEmail = () => later(() => undefined);
export const EmailAuthProvider = { credential: (email, password) => ({ email, password }) };
