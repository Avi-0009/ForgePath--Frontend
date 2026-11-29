import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, Eye, EyeOff, Loader2, Lock, Mail, ShieldCheck } from "lucide-react";
import { RequestPasswordReset, ResetPassword } from "../Api/Auth";
import { getApiError } from "../utils/apiError";
import { resetEmailSchema, resetPasswordSchema } from "./authForm";
import logo from "../assets/forgepath.svg";

const ForgotPasswordPage = () => {
  const navigate = useNavigate();
  const [step, setStep] = useState<"request" | "reset">("request");
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [resendDelay, setResendDelay] = useState(0);

  useEffect(() => {
    if (step !== "reset") return;
    const timer = window.setInterval(() => setResendDelay((seconds) => Math.max(0, seconds - 1)), 1000);
    return () => window.clearInterval(timer);
  }, [step]);

  const requestCode = async () => {
    setError("");
    const parsed = resetEmailSchema.safeParse(email);
    if (!parsed.success) {
      setError(parsed.error.issues[0].message);
      return;
    }
    setIsLoading(true);
    try {
      await RequestPasswordReset(parsed.data);
      setEmail(parsed.data);
      setStep("reset");
      setResendDelay(60);
    } catch (cause) {
      setError(await getApiError(cause, "Could not request a reset code. Please try again."));
    } finally {
      setIsLoading(false);
    }
  };

  const handleRequestCode = (event: React.FormEvent) => {
    event.preventDefault();
    if (!isLoading) void requestCode();
  };

  const handleResetPassword = async (event: React.FormEvent) => {
    event.preventDefault();
    if (isLoading) return;
    setError("");
    const parsed = resetPasswordSchema.safeParse({ otp, newPassword });
    if (!parsed.success) {
      setError(parsed.error.issues[0].message);
      return;
    }
    setIsLoading(true);
    try {
      await ResetPassword(email, parsed.data.otp, parsed.data.newPassword);
      setNewPassword("");
      setOtp("");
      navigate("/auth", { replace: true, state: { passwordReset: true, identifier: email } });
    } catch (cause) {
      setError(await getApiError(cause, "Could not reset your password. Check the code and try again."));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <main className="flex min-h-dvh items-center justify-center bg-app-bg p-4 sm:p-8">
      <section className="w-full max-w-lg rounded-2xl border border-app-line bg-app-panel p-6 shadow-panel sm:p-9" aria-labelledby="recovery-title">
        <div className="mb-8 flex items-center gap-3">
          <div className="grid size-11 place-items-center rounded-xl border border-app-line bg-app-icon-bg"><img src={logo} alt="" className="size-9" /></div>
          <div><p className="font-manrope text-base font-extrabold text-app-text">ForgePath</p><p className="text-2xs uppercase tracking-eyebrow text-app-muted">Account recovery</p></div>
        </div>

        {step === "request" ? <Link to="/auth" className="mb-6 inline-flex items-center gap-2 text-xs text-app-muted hover:text-app-text"><ArrowLeft size={15} />Back to sign in</Link>
          : <button type="button" onClick={() => { setStep("request"); setError(""); }} className="mb-6 inline-flex items-center gap-2 text-xs text-app-muted hover:text-app-text"><ArrowLeft size={15} />Change email</button>}

        <div className="mb-7">
          <div className="mb-3 grid size-10 place-items-center rounded-lg border border-app-accent-line-hover bg-app-accent-soft-hover text-app-accent"><ShieldCheck size={19} /></div>
          <h1 id="recovery-title" className="font-manrope text-2xl font-extrabold tracking-tight text-app-text sm:text-3xl">{step === "request" ? "Reset your password" : "Enter your reset code"}</h1>
          <p className="mt-2 text-sm leading-relaxed text-app-muted">{step === "request"
            ? "Enter your account email. If an account matches, we will send a six-digit code."
            : <>If an account matches <strong className="font-semibold text-app-text">{email}</strong>, a code has been sent. Enter it with a new password.</>}</p>
        </div>

        {error && <p role="alert" className="mb-5 rounded-lg border border-status-amber-line bg-status-amber-bg p-3 text-xs text-status-amber">{error}</p>}

        {step === "request" ? (
          <form onSubmit={handleRequestCode} className="space-y-5">
            <div>
              <label htmlFor="reset-email" className="form-label">Email address</label>
              <div className="relative"><Mail size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-app-dim" />
                <input id="reset-email" type="email" autoComplete="email" className="input pl-10" placeholder="name@example.com"
                  value={email} onChange={(event) => setEmail(event.target.value)} maxLength={254} disabled={isLoading} /></div>
            </div>
            <button type="submit" disabled={isLoading} className="btn btn-primary h-11 w-full disabled:opacity-60">
              {isLoading ? <><Loader2 size={16} className="animate-spin" />Requesting code...</> : "Send reset code"}
            </button>
          </form>
        ) : (
          <form onSubmit={handleResetPassword} className="space-y-5">
            <div>
              <label htmlFor="reset-otp" className="form-label">Six-digit code</label>
              <input id="reset-otp" type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6}
                className="input font-mono tracking-[0.3em]" placeholder="000000" value={otp}
                onChange={(event) => setOtp(event.target.value.replace(/\D/g, ""))} disabled={isLoading} />
            </div>
            <div>
              <label htmlFor="reset-password" className="form-label">New password</label>
              <div className="relative"><Lock size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-app-dim" />
                <input id="reset-password" type={showPassword ? "text" : "password"} autoComplete="new-password"
                  minLength={8} maxLength={128} className="input pl-10 pr-12" placeholder="At least 8 characters"
                  value={newPassword} onChange={(event) => setNewPassword(event.target.value)} disabled={isLoading} />
                <button type="button" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute right-1 top-1/2 flex size-10 -translate-y-1/2 items-center justify-center rounded-md text-app-dim hover:text-app-text">
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}</button></div>
              <p className="mt-2 text-2xs text-app-muted">Use 8 to 128 characters.</p>
            </div>
            <button type="submit" disabled={isLoading} className="btn btn-primary h-11 w-full disabled:opacity-60">
              {isLoading ? <><Loader2 size={16} className="animate-spin" />Updating password...</> : "Reset password"}
            </button>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-app-muted">
              <span>Didn't receive a code?</span>
              <button type="button" disabled={isLoading || resendDelay > 0} onClick={() => void requestCode()}
                className="font-semibold text-app-accent disabled:cursor-wait disabled:text-app-dim">
                {resendDelay > 0 ? `Resend in ${resendDelay}s` : "Resend code"}
              </button>
            </div>
          </form>
        )}
      </section>
    </main>
  );
};

export default ForgotPasswordPage;
