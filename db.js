/* Tiny IndexedDB wrapper — everything is stored on this device. */
const DB = (() => {
  let dbp;
  function open() {
    if (dbp) return dbp;
    dbp = new Promise((resolve, reject) => {
      const req = indexedDB.open('carty', 1);
      req.onupgradeneeded = () => {
        const d = req.result;
        d.createObjectStore('users', { keyPath: 'email' });
        d.createObjectStore('binders', { keyPath: 'id' }).createIndex('user', 'userId');
        d.createObjectStore('cards', { keyPath: 'id' }).createIndex('user', 'userId');
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return dbp;
  }
  async function run(store, mode, fn) {
    const d = await open();
    return new Promise((resolve, reject) => {
      const t = d.transaction(store, mode);
      const req = fn(t.objectStore(store));
      let out;
      if (req) req.onsuccess = () => { out = req.result; };
      t.oncomplete = () => resolve(out);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    });
  }
  return {
    get: (s, k) => run(s, 'readonly', st => st.get(k)),
    put: (s, v) => run(s, 'readwrite', st => st.put(v)),
    del: (s, k) => run(s, 'readwrite', st => st.delete(k)),
    byUser: (s, u) => run(s, 'readonly', st => st.index('user').getAll(u)),
  };
})();
