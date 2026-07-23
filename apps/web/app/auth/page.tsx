import { AuthenticationShell, Button, Checkbox, Input } from '@playsync/ui';

export default function AuthenticationPreviewPage() {
  return (
    <AuthenticationShell
      title="Welcome back"
      description="Use this local-only shell to review the authentication experience."
    >
      <form className="auth-preview-form">
        <Input label="Email address" type="email" placeholder="organizer@example.com" />
        <Input label="Password" type="password" placeholder="Enter your password" />
        <div className="auth-preview-form__row">
          <Checkbox label="Remember me" />
          <a href="#password-reset">Forgot password?</a>
        </div>
        <Button type="button" size="lg">
          Sign in preview
        </Button>
        <p>
          Authentication is intentionally not connected in this milestone. This page validates the
          shell and controls only.
        </p>
      </form>
    </AuthenticationShell>
  );
}
