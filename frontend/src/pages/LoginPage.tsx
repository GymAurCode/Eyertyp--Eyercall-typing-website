import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { useAuthStore } from "../stores/authStore";
import {
  AuthShell,
  AuthSwitch,
  Button,
  FormError,
  Input,
} from "../components/ui";

export default function LoginPage() {
  const { login, error, clearError } = useAuthStore();
  const navigate = useNavigate();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    const ok = await login(identifier, password);
    setSubmitting(false);
    if (ok) navigate("/dashboard");
  };

  return (
    <AuthShell
      title="Welcome back"
      subtitle="Log in to save your results and track your progress."
      footer={<AuthSwitch prefix="New here?" to="/register" linkLabel="Create an account" />}
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
        <FormError message={error} />

        <Input
          label="Username or email"
          value={identifier}
          onChange={(e) => {
            setIdentifier(e.target.value);
            clearError();
          }}
          required
          autoFocus
          autoComplete="username"
          name="username"
        />

        <Input
          label="Password"
          type="password"
          value={password}
          onChange={(e) => {
            setPassword(e.target.value);
            clearError();
          }}
          required
          autoComplete="current-password"
          name="password"
        />

        <Button
          type="submit"
          variant="primary"
          size="lg"
          block
          loading={submitting}
        >
          {submitting ? "Signing in…" : "Log in"}
        </Button>
      </form>
    </AuthShell>
  );
}
