// Shared client for the Rose frontend. Serve behind the same origin as the existing bridge.
export class BridgeError extends Error {
  constructor(public status: number, public payload: unknown) {
    super("Bridge request failed: " + status);
  }
}
async function request<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  const response = await fetch("/api/" + path, {
    method, credentials: "same-origin", cache: "no-store",
    headers: body === undefined ? { Accept: "application/json" } : { Accept: "application/json", "Content-Type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
  const payload = await response.json();
  if (!response.ok || payload?.ok === false) throw new BridgeError(response.status, payload);
  return payload as T;
}
export const roseApi = {
  session: <T>() => request<T>("auth/me"),
  login: <T>(body: unknown) => request<T>("auth/login", "POST", body),
  register: <T>(body: unknown) => request<T>("auth/register", "POST", body),
  logout: () => request("auth/logout", "POST"),
  status: <T>() => request<T>("status"),
  plans: <T>() => request<T>("store/plans"),
  vipPlans: <T>() => request<T>("store/vip-plans"),
  wallet: <T>() => request<T>("member/wallet"),
  subscriptions: <T>() => request<T>("member/subscriptions"),
  profile: <T>() => request<T>("member/profile"),
  commerce: <T>() => request<T>("member/commerce"),
  ownerDashboard: <T>() => request<T>("owner/dashboard"),
};
