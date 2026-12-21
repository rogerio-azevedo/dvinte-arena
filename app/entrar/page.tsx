import { Suspense } from "react";
import { LoginForm } from "@/components/LoginForm";

export default function LoginPage() {
  return (
    <Suspense fallback={<p className="p-8 text-[#b9a48a]">Abrindo o login...</p>}>
      <LoginForm />
    </Suspense>
  );
}
