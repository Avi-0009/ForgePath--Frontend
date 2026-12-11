import { useState } from "react";
import {
  Mail,
  Lock,
  ArrowRight,
  Eye,
  EyeOff,
  UserRound,
  AtSign,
} from "lucide-react";
import { Register } from "../../Api/Auth";
import { getApiError } from "../../utils/apiError";
import logo from '../../assets/forgepath.svg';
import { signupSchema } from "../../pages/authForm";

interface SignupFormProps {
  setIsSignUp: (val: boolean) => void;
  onRegistered: (identifier: string, notice: string) => void;
}
const SignupForm = ({ setIsSignUp, onRegistered }: SignupFormProps) => {
  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setFormError("");

    const parsed = signupSchema.safeParse({ fullName, username, email, password });
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? "Invalid signup details.");
      return;
    }

    try {
      setIsSubmitting(true);
      const result = await Register(
        parsed.data.fullName,
        parsed.data.username,
        parsed.data.email,
        parsed.data.password,
      );
      setPassword("");
      if ("message" in result) {
        onRegistered(parsed.data.email, result.message);
      } else {
        onRegistered(parsed.data.username, "Account created. Sign in with your new password.");
      }
    } catch (err: unknown) {
      setFormError(await getApiError(err, "Unable to create your account."));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="w-full max-w-md mx-auto">
      {/* Mobile-only brand */}
      <div className="flex md:hidden items-center gap-2 mb-8">
        <div className="w-9 h-9 rounded-xl bg-app-accent text-app-accent-ink grid place-items-center">
          <img src={logo} alt="ForgePath Logo" className="w-10 h-10 absolute" />
        </div>
        <div className="font-manrope font-extrabold tracking-tight text-app-text">
          ForgePath
        </div>
      </div>

      <div className="mb-8">
        <div className="text-micro tracking-eyebrow uppercase text-app-dim font-bold mb-2">
          GET STARTED
        </div>
        <h1 className="font-manrope text-3xl font-extrabold tracking-tight text-app-text mb-2">
          Create your account
        </h1>
        <p className="text-app-muted text-sm">
          Create a private workspace for your projects.
        </p>
      </div>

      <form className="space-y-4" onSubmit={handleSubmit}>
        <div>
          <label className="form-label" htmlFor="signup-full-name">
            Full name
          </label>

          <div className="relative">
            <UserRound className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-app-dim" />

            <input
              id="signup-full-name"
              type="text"
              autoComplete="name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              maxLength={100}
              placeholder="Your full name"
              className="input pl-10 pr-3"
            />
          </div>
        </div>

        <div>
          <label className="form-label" htmlFor="signup-username">
            Username
          </label>

          <div className="relative">
            <AtSign className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-app-dim" />

            <input
              id="signup-username"
              type="text"
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              maxLength={20}
              placeholder="Choose a username"
              className="input pl-10 pr-3"
            />
          </div>
        </div>

        <div>
          <label className="form-label" htmlFor="signup-email">
            Email address
          </label>
          <div className="relative">
            <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-app-dim" />
            <input
              id="signup-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              maxLength={254}
              placeholder="you@example.com"
              className="input pl-10 pr-3"
            />
          </div>
        </div>

        <div>
          <label className="form-label" htmlFor="signup-password">
            Password
          </label>
          <div className="relative">
            <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-app-dim" />
            <input
              id="signup-password"
              type={showPassword ? "text" : "password"}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              maxLength={128}
              minLength={8}
              placeholder="At least 8 characters"
              className="input pl-10 pr-12"
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              className="absolute right-1 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-md text-app-dim hover:text-app-text transition-colors"
              aria-label={showPassword ? "Hide password" : "Show password"}
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {formError && (
          <div role="alert" className="text-status-red text-xs font-medium px-1">
            {formError}
          </div>
        )}

        <button
          type="submit"
          disabled={isSubmitting}
          className="btn btn-primary w-full h-11 disabled:opacity-60 disabled:cursor-not-allowed mt-2"
        >
          {isSubmitting ? "Creating account…" : "Create account"}
          <ArrowRight className="w-4 h-4 ml-2" />
        </button>
      </form>

      <div className="mt-6 flex flex-col gap-4 text-center text-sm text-app-muted md:hidden">
        <div>
          Already have an account?{" "}
          <button
            onClick={() => setIsSignUp(false)}
            className="text-app-accent font-semibold hover:underline underline-offset-4"
          >
            Sign in
          </button>
        </div>
      </div>
    </div>
  );
};

export default SignupForm;
