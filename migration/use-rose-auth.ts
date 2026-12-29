"use client";
import { useCallback, useEffect, useState } from "react";
import { roseApi, BridgeError } from "./rose-api";
export interface RoseUser {
 id: string; name: string; email: string; provider: string;
 emailVerified: boolean; isOwner: boolean; role: "owner" | "member"; createdAt: number;
}
type AuthResponse = { ok: true; user: RoseUser };
export function useRoseAuth() {
 const [user, setUser] = useState<RoseUser | null>(null);
 const [loading, setLoading] = useState(true);
 const [error, setError] = useState<string | null>(null);
 const refresh = useCallback(async () => {
   setLoading(true); setError(null);
   try { setUser((await roseApi.session<AuthResponse>()).user); }
   catch (e) { setUser(null); if (!(e instanceof BridgeError && e.status === 401)) setError("Não foi possível consultar a sessão."); }
   finally { setLoading(false); }
 }, []);
 useEffect(() => { void refresh(); }, [refresh]);
 async function authenticate(email: string, password: string, name?: string) {
   setLoading(true); setError(null);
   try {
     const result = name === undefined
       ? await roseApi.login<AuthResponse>({ email, password })
       : await roseApi.register<AuthResponse>({ email, password, name });
     setUser(result.user); return result.user;
   } catch (e) {
     const code = e instanceof BridgeError ? (e.payload as {error?: string})?.error : undefined;
     setError(({invalid_credentials:"E-mail ou senha incorretos.", invalid_email:"E-mail inválido.", weak_password:"Use pelo menos oito caracteres.", email_exists:"E-mail já cadastrado."} as Record<string,string>)[code ?? ""] ?? "Não foi possível autenticar.");
     return null;
   } finally { setLoading(false); }
 }
 async function logout() {
   setLoading(true); setError(null);
   try { await roseApi.logout(); setUser(null); }
   catch { setError("Não foi possível encerrar a sessão."); }
   finally { setLoading(false); }
 }
 return { user, loading, error, refresh, authenticate, logout };
}
