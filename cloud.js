(function () {
  "use strict";
  var listeners = { data: null, status: null };
  var db = null, auth = null, unsubscribe = null, applyingRemote = false;
  var configured = !!(window.FIREBASE_CONFIG && window.FIREBASE_CONFIG.apiKey && window.FIREBASE_CONFIG.projectId);
  function status(text, mode, user) { if (listeners.status) listeners.status({ text: text, mode: mode || "local", user: user || null }); }
  function docFor(user) { return db.collection("users").doc(user.uid).collection("cashflow").doc("state"); }
  function valid(value) { return value && Array.isArray(value.fixed) && Array.isArray(value.records); }
  window.CashflowCloud = {
    configured: configured,
    onData: function (fn) { listeners.data = fn; },
    onStatus: function (fn) { listeners.status = fn; if (!configured) status("尚未設定雲端", "local"); },
    isApplyingRemote: function () { return applyingRemote; },
    init: function () {
      if (!configured || !window.firebase) return;
      firebase.initializeApp(window.FIREBASE_CONFIG); auth = firebase.auth(); db = firebase.firestore();
      auth.onAuthStateChanged(async function (user) {
        if (unsubscribe) { unsubscribe(); unsubscribe = null; }
        if (!user) { status("僅儲存於本機", "local"); return; }
        status("正在連接雲端…", "syncing", user);
        try {
          var ref = docFor(user), snap = await ref.get();
          if (!snap.exists) {
            var local = window.CashflowApp && window.CashflowApp.getState();
            if (valid(local)) await ref.set({ data: local, updatedAt: firebase.firestore.FieldValue.serverTimestamp() });
          } else if (valid(snap.data().data) && listeners.data) {
            applyingRemote = true; listeners.data(snap.data().data); applyingRemote = false;
          }
          unsubscribe = ref.onSnapshot(function (next) {
            var value = next.exists && next.data().data;
            if (valid(value) && listeners.data) { applyingRemote = true; listeners.data(value); applyingRemote = false; }
            status("已同步 · " + (user.email || "Google 帳號"), "online", user);
          }, function (error) { status(error.code === "permission-denied" ? "帳號沒有雲端權限" : "同步失敗", "error", user); });
        } catch (error) { applyingRemote = false; status(error.code === "permission-denied" ? "帳號沒有雲端權限" : "同步失敗", "error", user); }
      });
    },
    login: function () {
      if (!configured) { alert("請先依 README 設定 firebase-config.js。"); return; }
      return auth.signInWithPopup(new firebase.auth.GoogleAuthProvider()).catch(function (error) {
        if (error.code === "auth/popup-blocked" || error.code === "auth/operation-not-supported-in-this-environment") return auth.signInWithRedirect(new firebase.auth.GoogleAuthProvider());
        alert("Google 登入失敗：" + error.message);
      });
    },
    logout: function () { return auth && auth.signOut(); },
    save: function (data) {
      if (!auth || !auth.currentUser || applyingRemote) return Promise.resolve();
      status("正在同步…", "syncing", auth.currentUser);
      return docFor(auth.currentUser).set({ data: data, updatedAt: firebase.firestore.FieldValue.serverTimestamp() })
        .catch(function () { status("同步失敗，資料仍保留在本機", "error", auth.currentUser); });
    }
  };
})();
