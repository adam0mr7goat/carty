/* Supabase Auth + per-user cloud storage for Carty. */
const SUPABASE_URL = 'https://ifvppniociugxynkzqxq.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_8OHsfVRie8aSp5SEd_hKKw_51vVUY5T';

const CartyCloud = (() => {
  if (!window.supabase?.createClient) throw new Error('Supabase client did not load. Check your internet connection.');
  const client = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  });
  const table = name => name === 'binders' ? 'carty_binders' : name === 'cards' ? 'carty_cards' : null;
  async function currentUser() {
    const { data, error } = await client.auth.getSession();
    if (error) throw error;
    return data.session?.user || null;
  }
  async function put(name, value) {
    const user = await currentUser();
    if (!user) throw new Error('Please sign in before saving.');
    const target = table(name);
    if (!target) throw new Error('Unknown Carty data type.');
    const payload = { ...value, userId: user.id };
    const { error } = await client.from(target).upsert({ id: payload.id, user_id: user.id, payload });
    if (error) throw error;
    return payload;
  }
  function readLegacyLocal(email) {
    return new Promise(resolve => {
      if (!('indexedDB' in window)) return resolve(null);
      let opened;
      try { opened = indexedDB.open('carty'); } catch { return resolve(null); }
      opened.onupgradeneeded = () => { opened.transaction.abort(); };
      opened.onerror = () => resolve(null);
      opened.onsuccess = () => {
        const db = opened.result;
        if (!['users', 'binders', 'cards'].every(name => db.objectStoreNames.contains(name))) { db.close(); return resolve(null); }
        try {
          const tx = db.transaction(['users', 'binders', 'cards'], 'readonly');
          const userReq = tx.objectStore('users').get(email);
          const binderReq = tx.objectStore('binders').index('user').getAll(email);
          const cardReq = tx.objectStore('cards').index('user').getAll(email);
          tx.oncomplete = () => { db.close(); resolve(userReq.result ? { binders: binderReq.result || [], cards: cardReq.result || [] } : null); };
          tx.onerror = tx.onabort = () => { db.close(); resolve(null); };
        } catch { db.close(); resolve(null); }
      };
    });
  }
  return {
    auth: client.auth,
    currentUser,
    readLegacyLocal,
    async byUser(name) {
      const user = await currentUser();
      if (!user) return [];
      const target = table(name);
      if (!target) throw new Error('Unknown Carty data type.');
      const { data, error } = await client.from(target).select('payload').eq('user_id', user.id);
      if (error) throw error;
      return (data || []).map(row => row.payload);
    },
    put,
    async del(name, id) {
      const target = table(name);
      if (!target) throw new Error('Unknown Carty data type.');
      const { error } = await client.from(target).delete().eq('id', id);
      if (error) throw error;
    },
    signIn: (email, password) => client.auth.signInWithPassword({ email, password }),
    signUp: (email, password, name) => client.auth.signUp({
      email,
      password,
      options: { data: { name }, emailRedirectTo: `${location.origin}${location.pathname}` },
    }),
    async friendRequests() {
      const { data, error } = await client.rpc('carty_friend_requests_for_me');
      if (error) throw error;
      return data || [];
    },
    async friendCounts() {
      const { data, error } = await client.rpc('carty_friend_counts');
      if (error) throw error;
      return data || [];
    },
    async requestFriend(email) {
      const { data, error } = await client.rpc('carty_request_friend', { p_email: email });
      if (error) throw error;
      return data;
    },
    async acceptFriend(id) {
      const { data, error } = await client.rpc('carty_accept_friend_request', { p_request_id: id });
      if (error) throw error;
      return data;
    },
    async cancelFriendRequest(id) {
      const { error } = await client.from('carty_friend_requests').delete().eq('id', id);
      if (error) throw error;
    },
    async removeFriend(id) {
      const { data, error } = await client.rpc('carty_remove_friend', { p_friend_id: id });
      if (error) throw error;
      return data;
    },
    async setAvatar(src) {
      const { data, error } = await client.auth.updateUser({ data: { avatar: src } });
      if (error) throw error;
      return data.user;
    },
    signOut: () => client.auth.signOut(),
  };
})();

/* Keep the existing app's DB API while storing records in Supabase. */
const DB = {
  byUser: name => CartyCloud.byUser(name),
  put: (name, value) => CartyCloud.put(name, value),
  del: (name, id) => CartyCloud.del(name, id),
};
