import { headers } from "next/headers";
import { auth } from "@/lib/auth";

export interface UserRecord {
  id: string;
  name: string;
  email: string;
  image?: string | null;
}

export async function getSessionUser(): Promise<UserRecord | null> {
  const session = await auth.api.getSession({
    headers: await headers(),
  });
  if (!session?.user) return null;
  return {
    id: session.user.id,
    name: session.user.name,
    email: session.user.email,
    image: session.user.image,
  };
}
