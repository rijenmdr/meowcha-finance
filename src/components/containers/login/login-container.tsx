import { LegalLinks } from "@/components/shared/legal-links";
import { LoginForm } from "./login-form";

export function LoginContainer() {
  return (
    <div className="flex min-h-screen flex-col bg-canvas p-5 font-sans text-15 text-ink">
      <div className="grid flex-1 place-items-center">
        <LoginForm />
      </div>
      <LegalLinks />
    </div>
  );
}
