import { cookies } from "next/headers";
import { getStore, newId, saveStore, type UserRecord } from "./store";

const COOKIE = "dvinte_session";

export async function getSessionUser(): Promise<UserRecord | null> {
  const jar = await cookies();
  const id = jar.get(COOKIE)?.value;
  if (!id) return null;
  const store = await getStore();
  return store.users.find((user) => user.id === id) ?? null;
}

export async function loginGuest(name: string): Promise<UserRecord> {
  const store = await getStore();
  const user: UserRecord = { id: newId("user"), name: name.trim() || "Aventureiro" };
  store.users.push(user);
  await saveStore();
  const jar = await cookies();
  jar.set(COOKIE, user.id, { httpOnly: true, sameSite: "lax", path: "/" });
  return user;
}

export async function logoutGuest(): Promise<void> {
  const jar = await cookies();
  jar.delete(COOKIE);
}
