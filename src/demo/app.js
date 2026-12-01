// Stand-in for "firebase/app". The demo never talks to Firebase.
export const initializeApp = (config = {}) => ({ name: "[demo]", options: config });
export const getApp = () => ({ name: "[demo]", options: {} });
