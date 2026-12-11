import { useState } from "react";
import { User, Lock, ArrowRight, Eye, EyeOff } from "lucide-react";
import { useNavigate, NavLink } from "react-router-dom";
import { ACCOUNT_ROUTES, needsEmailVerification } from "../../routing/accountRoutes";
import toast from "react-hot-toast";
import { Login } from "../../Api/Auth";
import { getApiError } from "../../utils/apiError";
import { useAuthStore } from "../../store/useAuthStore";
import logo from '../../assets/forgepath.svg';
import { loginSchema } from "../../pages/authForm";

interface LoginFormProps {
  setIsSignUp: (val: boolean) => void;
  initialIdentifier?: string;
  notice?: string;
}
const LoginForm = ({ setIsSignUp, initialIdentifier = "", notice }: LoginFormProps) => {
  const navigate = useNavigate();
  const { login } = useAuthStore();

  const [identifier, setIdentifier] = useState(initialIdentifier);
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setFormError("");

    const parsed = loginSchema.safeParse({ identifier, password });
    if (!parsed.success) return setFormError(parsed.error.issues[0].message);

    try {
      setIsSubmitting(true);

      const data = await Login(parsed.data.identifier, parsed.data.password);
      const user = data.user;

      login(
        {
          id: user.id,
          name: user.full_name,
          username: user.username,
          email: user.email,
          is_email_verified: user.is_email_verified,
          emailVerificationRequired: data.email_verification_required,
          avatar:
            user.full_name
              .trim()
              .split(/\s+/)
              .map((part) => part[0])
              .join("")
              .slice(0, 2)
              .toUpperCase() || "FP",
        },
        data.access_token,
      );

      toast.success("Signed in successfully!");
      const requiresVerification = needsEmailVerification({
        emailVerificationRequired: data.email_verification_required,
        is_email_verified: user.is_email_verified,
      });
      navigate(requiresVerification ? ACCOUNT_ROUTES.profile : "/");
    } catch (err) {
      const msg = await getApiError(err, "Invalid credentials.");
      setFormError(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="w-full max-w-md mx-auto">

      <div className="flex md:hidden items-center gap-2 mb-8">
        <div className="w-9 h-9 rounded-xl bg-app-accent text-app-accent-ink grid place-items-center">
          <img src={logo} alt="ForgePath Logo" className="w-10 h-10  absolute" />
        </div>
        <div className="font-manrope font-extrabold tracking-tight text-app-text">
          ForgePath
        </div>
      </div>

      <div className="mb-8">
        <div className="text-micro tracking-eyebrow uppercase text-app-dim font-bold mb-2">
          WELCOME BACK
        </div>
        <h1 className="font-manrope text-3xl font-extrabold tracking-tight text-app-text mb-2">
          Sign in
        </h1>
        <p className="text-app-muted text-sm">
          Access your workspace, investigations, and patches.
        </p>
      </div>

      {notice && <p role="status" className="mb-5 rounded-lg border border-status-green-line bg-status-green-bg p-3 text-xs text-status-green">{notice}</p>}

      <form className="space-y-4" onSubmit={handleSubmit}>
        <div>
          <label className="form-label" htmlFor="login-identifier">
            Username or email
          </label>
          <div className="relative">
            <User className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-app-dim" />
            <input
              id="login-identifier"
              type="text"
              autoComplete="username"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              maxLength={254}
              placeholder="Username or Email"
              className="input pl-10 pr-3"
            />
          </div>
        </div>

        <div>
          <label className="form-label" htmlFor="login-password">
            Password
          </label>
          <div className="relative">
            <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-app-dim" />
            <input
              id="login-password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              maxLength={128}
              placeholder="Your password"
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
          {isSubmitting ? "Signing in…" : "Sign in"}
          <ArrowRight className="w-4 h-4 ml-2" />
        </button>
      </form>

      <div className="flex justify-center items-center mt-6 mb-1.5">
        <NavLink to="/forgot-password" className="text-xs text-app-accent hover:underline font-medium">Forgot Password?</NavLink>
      </div>

      <div className="mt-6 flex flex-col gap-4 text-center text-sm text-app-muted md:hidden">
        <div>
          Don't have an account?{" "}
          <button
            onClick={() => setIsSignUp(true)}
            className="text-app-accent font-semibold hover:underline underline-offset-4"
          >
            Sign up
          </button>
        </div>

      </div>
    </div>
  );
};

export default LoginForm;
