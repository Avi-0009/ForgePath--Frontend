import { useState } from "react";
import { AtSign, CheckCircle2, KeyRound, Loader2, LogOut, Mail, Save, ShieldAlert, UserRound } from "lucide-react";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import { useAuthStore } from "../store/useAuthStore";
import { Logout, RequestEmailVerification, VerifyEmailOtp } from "../Api/Auth";
import { updateProfile } from "../Api/Profile";
import { requestWithTokenRefresh } from "../Api/AuthenticatedRequest";
import { revokeAndClearSession } from "../services/signOut";
import { createWorkspaceRequestGuard } from "../store/useWorkspaceStore";
import { getApiError } from "../utils/apiError";
import { buildProfileUpdatePayload, profileDraftHasChanges, profileStoreUpdate } from "./profileForm";
import { needsEmailVerification } from "../routing/accountRoutes";

const initials = (name: string): string => name.trim().split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase() || "FP";

const ProfilePage = () => {
  const { user, token, updateUser, logout } = useAuthStore();
  const navigate = useNavigate();
  const [name, setName] = useState(user?.name ?? "");
  const [username, setUsername] = useState(user?.username ?? "");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [isSendingVerification, setIsSendingVerification] = useState(false);
  const [showOtpVerify, setShowOtpVerify] = useState(false);
  const [otp, setOtp] = useState("");
  const [isVerifying, setIsVerifying] = useState(false);
  const email = user?.email ?? "";
  const isEmailVerified = user?.is_email_verified === true;
  const verificationPending = user !== null && needsEmailVerification(user);
  const hasChanges = profileDraftHasChanges(name, username, user);

  const handleSaveProfile = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!user || !token || isSubmitting || !hasChanges || verificationPending) return;
    const isCurrent = createWorkspaceRequestGuard();
    let payload;
    try {
      payload = buildProfileUpdatePayload(name, username);
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "Invalid profile details.");
      return;
    }
    setIsSubmitting(true);
    try {
      const updated = await updateProfile(token, payload);
      if (!isCurrent()) return;
      const storeUpdate = profileStoreUpdate(user.id, useAuthStore.getState().user?.id, updated);
      if (!storeUpdate) return;
      updateUser(storeUpdate);
      setName(updated.full_name);
      setUsername(updated.username);
      toast.success("Profile updated.");
    } catch (cause) {
      if (isCurrent()) toast.error(await getApiError(cause, "Could not update your profile."));
    } finally {
      if (isCurrent()) setIsSubmitting(false);
    }
  };

  const handleSendVerification = async () => {
    if (!user || !token || isSendingVerification) return;
    const isCurrent = createWorkspaceRequestGuard();
    setIsSendingVerification(true);
    try {
      await requestWithTokenRefresh(token, RequestEmailVerification);
      if (!isCurrent()) return;
      setShowOtpVerify(true);
      toast.success(`Verification code sent to ${email}`);
    } catch (cause) {
      if (isCurrent()) toast.error(await getApiError(cause, "Could not request a verification code."));
    } finally {
      if (isCurrent()) setIsSendingVerification(false);
    }
  };

  const handleVerifyOtp = async () => {
    if (!/^[0-9]{6}$/.test(otp)) {
      toast.error("Enter the six-digit verification code.");
      return;
    }
    if (!user || !token || isVerifying) return;
    const isCurrent = createWorkspaceRequestGuard();
    setIsVerifying(true);
    try {
      const verified = await requestWithTokenRefresh(token, (accessToken) => VerifyEmailOtp(accessToken, otp));
      if (!isCurrent() || useAuthStore.getState().user?.id !== user.id) return;
      if (verified.id !== user.id || !verified.is_email_verified) {
        toast.error("Email verification could not be confirmed.");
        return;
      }
      updateUser({ is_email_verified: true });
      setShowOtpVerify(false);
      setOtp("");
      toast.success("Email verified.");
      if (verificationPending) navigate("/", { replace: true });
    } catch (cause) {
      if (isCurrent()) toast.error(await getApiError(cause, "Invalid or expired verification code."));
    } finally {
      if (isCurrent()) setIsVerifying(false);
    }
  };

  const handleSignOut = async () => {
    if (isSigningOut) return;
    setIsSigningOut(true);
    try {
      await revokeAndClearSession(Logout, logout);
      toast.success("Signed out.");
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "Could not confirm sign-out.");
    } finally {
      setIsSigningOut(false);
      navigate("/auth");
    }
  };

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <header>
        <p className="text-micro font-bold uppercase tracking-eyebrow text-app-dim">ACCOUNT / PROFILE</p>
        <h1 className="mt-1 font-manrope text-3xl font-extrabold tracking-tight text-app-text">Your profile</h1>
        <p className="mt-2 text-sm text-app-muted">{verificationPending
          ? "Verify your email to open your ForgePath workspace."
          : "Manage how your account appears in ForgePath."}</p>
      </header>

      <section className="flex flex-wrap items-center gap-4 rounded-panel border border-app-line bg-app-panel p-5 sm:p-6" aria-label="Account overview">
        <div className="grid size-16 shrink-0 place-items-center rounded-2xl border border-app-accent-line-hover bg-app-accent-soft-hover font-manrope text-xl font-extrabold text-app-accent">
          {initials(user?.name ?? "")}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate font-manrope text-lg font-bold text-app-text">{user?.name}</p>
          <p className="truncate text-sm text-app-muted">@{user?.username}</p>
        </div>
        <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold ${isEmailVerified
          ? "border-status-green-line bg-status-green-bg text-status-green"
          : "border-status-amber-line bg-status-amber-bg text-status-amber"}`}>
          {isEmailVerified ? <CheckCircle2 size={14} /> : <ShieldAlert size={14} />}
          {isEmailVerified ? "Email verified" : "Email not verified"}
        </span>
      </section>

      <div className="grid min-w-0 gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(260px,0.65fr)]">
        <section className="min-w-0 rounded-panel border border-app-line bg-app-panel p-5 sm:p-6" aria-labelledby="details-title">
          <h2 id="details-title" className="font-manrope text-base font-bold text-app-text">Personal details</h2>
          <p className="mt-1 text-xs text-app-muted">Your name and username can be updated here.</p>
          <form onSubmit={handleSaveProfile} className="mt-6 space-y-5">
            <div>
              <label htmlFor="profile-full-name" className="form-label">Full name</label>
              <div className="relative"><UserRound size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-app-dim" />
                <input id="profile-full-name" name="full_name" type="text" autoComplete="name" required maxLength={100}
                  value={name} onChange={(event) => setName(event.target.value)} disabled={isSubmitting || !user || verificationPending}
                  className="input pl-10" placeholder="Your full name" /></div>
            </div>
            <div>
              <label htmlFor="profile-username" className="form-label">Username</label>
              <div className="relative"><AtSign size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-app-dim" />
                <input id="profile-username" name="username" type="text" autoComplete="username" required minLength={3} maxLength={20}
                  pattern="[a-z0-9_]{3,20}" value={username}
                  onChange={(event) => setUsername(event.target.value.toLowerCase().replace(/\s+/g, ""))}
                  disabled={isSubmitting || !user || verificationPending} className="input pl-10" placeholder="username" /></div>
              <p className="mt-2 text-2xs text-app-muted">3 to 20 lowercase letters, numbers, or underscores. Must be unique.</p>
            </div>
            <div>
              <label htmlFor="profile-email" className="form-label">Email address</label>
              <div className="relative"><Mail size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-app-dim" />
                <input id="profile-email" type="email" value={email} readOnly className="input pl-10 text-app-muted" /></div>
              <p className="mt-2 text-2xs text-app-muted">Email changes are not available from this page.</p>
            </div>
            <div className="border-t border-app-line pt-5">
              <button type="submit" disabled={isSubmitting || !hasChanges || !user || verificationPending} className="btn btn-primary h-11 w-full disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto">
                {isSubmitting ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
                {isSubmitting ? "Saving..." : "Save changes"}
              </button>
            </div>
          </form>
        </section>

        <aside className="space-y-5">
          <section className="rounded-panel border border-app-line bg-app-panel p-5 sm:p-6" aria-labelledby="security-title">
            <h2 id="security-title" className="font-manrope text-base font-bold text-app-text">Email verification</h2>
            <p className="mt-2 text-xs leading-relaxed text-app-muted">{isEmailVerified
              ? "Your account email is verified."
              : "Verify your email to confirm this account belongs to you."}</p>
            {!isEmailVerified && !showOtpVerify && <button type="button" onClick={() => void handleSendVerification()}
              disabled={isSendingVerification} className="btn mt-5 h-10 w-full disabled:opacity-50">
              {isSendingVerification ? <Loader2 size={16} className="animate-spin" /> : <Mail size={16} />}
              {isSendingVerification ? "Sending code..." : "Send verification code"}
            </button>}
            {!isEmailVerified && showOtpVerify && <div className="mt-5 space-y-3">
              <label htmlFor="profile-otp" className="form-label">Six-digit code</label>
              <div className="relative"><KeyRound size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-app-dim" />
                <input id="profile-otp" type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6}
                  value={otp} onChange={(event) => setOtp(event.target.value.replace(/\D/g, ""))}
                  disabled={isVerifying} className="input pl-10 font-mono tracking-[0.2em]" placeholder="000000" /></div>
              <div className="flex gap-2">
                <button type="button" onClick={() => void handleVerifyOtp()} disabled={isVerifying || otp.length !== 6}
                  className="btn btn-primary h-10 flex-1 disabled:opacity-50">{isVerifying ? "Verifying..." : "Verify email"}</button>
                <button type="button" onClick={() => { setShowOtpVerify(false); setOtp(""); }} className="btn h-10">Cancel</button>
              </div>
            </div>}
          </section>
          <section className="rounded-panel border border-app-line bg-app-panel p-5 sm:p-6" aria-labelledby="session-title">
            <h2 id="session-title" className="font-manrope text-base font-bold text-app-text">Session</h2>
            <p className="mt-2 text-xs leading-relaxed text-app-muted">Sign out of this browser and revoke its refresh session.</p>
            <button type="button" onClick={() => void handleSignOut()} disabled={isSigningOut || !user || !token}
              className="btn mt-5 h-10 w-full border-status-red/40 text-status-red hover:bg-status-red/10 disabled:opacity-50">
              {isSigningOut ? <Loader2 size={16} className="animate-spin" /> : <LogOut size={16} />}
              {isSigningOut ? "Signing out..." : "Sign out"}
            </button>
          </section>
        </aside>
      </div>
    </div>
  );
};

export default ProfilePage;
