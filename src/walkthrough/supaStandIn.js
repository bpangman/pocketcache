// src/walkthrough/supaStandIn.js
//
// What lib/supa.js hands out instead of the real Supabase client while the
// walkthrough is on. The real client is never built there, so nothing reads
// or writes a session token, inspects the address for sign-in markers or
// opens a connection.
//
// THE ONE RULE: this stand-in never invents a session. Every auth call answers
// "nobody is signed in" and every function call answers with an error, so a
// call site nobody guarded takes the branch the code already has for a
// signed-out visitor - and makes no request. The imitation sign-ins live one
// layer up, in the libs (donorAuth.js, adminAuth.js), never here.
//
// Only the members src/ actually uses. An object of functions: nothing runs
// while the file is being imported.

async function noSession() {
  return { data: { session: null }, error: null };
}

async function noUser() {
  return { data: { user: null }, error: null };
}

async function refused() {
  return { data: { session: null, user: null, url: null }, error: { message: 'walkthrough', status: 0 } };
}

export const wtSupabase = {
  auth: {
    getSession: noSession,
    getUser: noUser,
    signOut: async () => ({ error: null }),
    signInWithOtp: refused,
    verifyOtp: refused,
    signInWithOAuth: refused,
    updateUser: refused,
    refreshSession: refused,
    exchangeCodeForSession: refused,
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
  },
  functions: {
    invoke: async () => ({ data: null, error: { message: 'walkthrough' } }),
  },
};
