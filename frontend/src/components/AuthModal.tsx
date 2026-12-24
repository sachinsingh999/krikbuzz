import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  ArrowRight,
  BarChart2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  MessageSquare,
  PlayCircle,
  Sparkles,
  User as UserIcon,
  UserPlus,
  X,
} from "lucide-react";
import { api, ApiError } from "../api/client";
import type { User } from "../types";

interface AuthModalProps {
  open: boolean;
  initialMode?: "login" | "signup";
  onClose: () => void;
  onSuccess: (token: string, user: User) => void;
}

export function AuthModal({
  open,
  initialMode = "login",
  onClose,
  onSuccess,
}: AuthModalProps) {
  const [mode, setMode] = useState<"login" | "signup">(initialMode);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const firstInputRef = useRef<HTMLInputElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    setMode(initialMode);
    setError(null);
    setShowPassword(false);
  }, [open, initialMode]);

  // Focus first input ONLY when opening or switching mode (never on parent live-ball re-renders!)
  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => firstInputRef.current?.focus(), 40);
    return () => window.clearTimeout(timer);
  }, [open, mode]);

  // Escape-to-close listener uses a stable ref so live re-renders don't re-bind or steal focus
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseRef.current();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);

  if (!open) return null;

  const isSignup = mode === "signup";

  const switchMode = (next: "login" | "signup") => {
    if (next === mode) return;
    setMode(next);
    setError(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = isSignup
        ? await api.signup({ name: name.trim(), email: email.trim(), password })
        : await api.login({ email: email.trim(), password });
      onSuccess(res.token, res.user);
      setName("");
      setEmail("");
      setPassword("");
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Authentication failed");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B131E]/65 p-4 backdrop-blur-[3px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative grid w-full max-w-[780px] grid-cols-1 overflow-hidden rounded-[26px] bg-white shadow-2xl dark:bg-[#161B22] md:min-h-[540px] md:grid-cols-[44%_56%]">
        {/* Left Stadium Brand Panel */}
        <div className="relative hidden flex-col justify-between overflow-hidden bg-[#0B131E] p-8 text-white md:flex">
          {/* Moody Cricket Stadium Night Scene (crisp inline SVG — zero external asset deps) */}
          <svg
            viewBox="0 0 360 560"
            preserveAspectRatio="xMidYMax slice"
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 h-full w-full"
          >
            <defs>
              <linearGradient id="kb-sky" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#070D17" />
                <stop offset="55%" stopColor="#0F1C2E" />
                <stop offset="100%" stopColor="#09131F" />
              </linearGradient>
              <radialGradient id="kb-floodlight-r" cx="82%" cy="22%" r="48%">
                <stop offset="0%" stopColor="#E2E8F0" stopOpacity="0.45" />
                <stop offset="30%" stopColor="#94A3B8" stopOpacity="0.16" />
                <stop offset="100%" stopColor="#0B131E" stopOpacity="0" />
              </radialGradient>
              <radialGradient id="kb-floodlight-l" cx="15%" cy="32%" r="40%">
                <stop offset="0%" stopColor="#CBD5E1" stopOpacity="0.18" />
                <stop offset="100%" stopColor="#0B131E" stopOpacity="0" />
              </radialGradient>
              <linearGradient id="kb-turf" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#14532D" />
                <stop offset="45%" stopColor="#1E5E24" />
                <stop offset="100%" stopColor="#0D2F13" />
              </linearGradient>
              <radialGradient id="kb-ball" cx="35%" cy="32%" r="65%">
                <stop offset="0%" stopColor="#DC2626" />
                <stop offset="52%" stopColor="#8B1218" />
                <stop offset="100%" stopColor="#3B070A" />
              </radialGradient>
              <linearGradient id="kb-stump" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#F5DEB3" />
                <stop offset="50%" stopColor="#C89F66" />
                <stop offset="100%" stopColor="#8A6332" />
              </linearGradient>
            </defs>

            {/* Night sky */}
            <rect width="360" height="560" fill="url(#kb-sky)" />
            <rect width="360" height="560" fill="url(#kb-floodlight-r)" />
            <rect width="360" height="560" fill="url(#kb-floodlight-l)" />

            {/* Distant stadium floodlight tower */}
            <g opacity="0.88">
              <line x1="258" y1="128" x2="246" y2="395" stroke="#334155" strokeWidth="4" />
              <g transform="translate(216 98) rotate(-8)">
                <rect x="0" y="0" width="58" height="34" rx="2" fill="#0F172A" stroke="#64748B" strokeWidth="1.2" />
                <g fill="#F8FAFC">
                  <rect x="6" y="6" width="8" height="5" rx="1" />
                  <rect x="18" y="6" width="8" height="5" rx="1" />
                  <rect x="30" y="6" width="8" height="5" rx="1" />
                  <rect x="42" y="6" width="8" height="5" rx="1" />
                  <rect x="6" y="15" width="8" height="5" rx="1" />
                  <rect x="18" y="15" width="8" height="5" rx="1" />
                  <rect x="30" y="15" width="8" height="5" rx="1" />
                  <rect x="42" y="15" width="8" height="5" rx="1" />
                  <rect x="6" y="24" width="8" height="5" rx="1" />
                  <rect x="18" y="24" width="8" height="5" rx="1" />
                  <rect x="30" y="24" width="8" height="5" rx="1" />
                  <rect x="42" y="24" width="8" height="5" rx="1" />
                </g>
              </g>
              {/* Soft light beam */}
              <polygon points="222,126 276,120 350,480 40,480" fill="#CBD5E1" opacity="0.06" />
            </g>

            {/* Stadium bowl & tiered stands */}
            <path d="M-20 405 Q175 352 380 400 L380 492 L-20 492 Z" fill="#111C2D" />
            <path d="M-20 422 Q175 376 380 418 L380 492 L-20 492 Z" fill="#162336" opacity="0.9" />
            <path d="M-20 440 Q175 402 380 436 L380 492 L-20 492 Z" fill="#1C2C42" opacity="0.7" />
            {/* Tiny crowd light specks */}
            <g fill="#E2E8F0" opacity="0.28">
              <circle cx="42" cy="434" r="1.2" /><circle cx="78" cy="428" r="1" />
              <circle cx="118" cy="424" r="1.1" /><circle cx="152" cy="421" r="1.2" />
              <circle cx="195" cy="422" r="1" /><circle cx="232" cy="426" r="1.2" />
              <circle cx="268" cy="432" r="1.1" /><circle cx="56" cy="449" r="1" />
              <circle cx="102" cy="445" r="1.2" /><circle cx="144" cy="443" r="1" />
              <circle cx="182" cy="443" r="1.1" /><circle cx="220" cy="446" r="1" />
              <circle cx="255" cy="450" r="1.2" />
            </g>

            {/* Lush turf field */}
            <path d="M-10 478 Q170 462 370 478 L370 560 L-10 560 Z" fill="url(#kb-turf)" />
            {/* Subtle mown grass highlight */}
            <ellipse cx="145" cy="526" rx="150" ry="26" fill="#4ADE80" opacity="0.08" />

            {/* Cricket stumps & bails */}
            <g transform="translate(152 442) rotate(5)">
              <rect x="0" y="6" width="8.5" height="90" rx="3" fill="url(#kb-stump)" />
              <rect x="20" y="4" width="8.5" height="92" rx="3" fill="url(#kb-stump)" />
              <rect x="40" y="6" width="8.5" height="90" rx="3" fill="url(#kb-stump)" />
              {/* Bails */}
              <rect x="1" y="1" width="21" height="4.2" rx="2" fill="#E6C993" />
              <rect x="27" y="1" width="21" height="4.2" rx="2" fill="#E6C993" />
            </g>

            {/* Ball shadow */}
            <ellipse cx="116" cy="534" rx="36" ry="8" fill="#041106" opacity="0.72" />

            {/* Red leather cricket ball */}
            <g transform="translate(114 503)">
              <circle cx="0" cy="0" r="32" fill="url(#kb-ball)" />
              <ellipse cx="-11" cy="-12" rx="12" ry="7" transform="rotate(-24 -11 -12)" fill="#FCA5A5" opacity="0.22" />
              {/* White stitched seam */}
              <path
                d="M-29 4 C-16 -18, 12 -22, 29 -2"
                fill="none"
                stroke="#F8FAFC"
                strokeWidth="1.6"
                strokeDasharray="3.2 2.4"
                opacity="0.9"
              />
              <path
                d="M-28 9 C-14 -12, 13 -16, 28 3"
                fill="none"
                stroke="#E2E8F0"
                strokeWidth="1.3"
                strokeDasharray="3.2 2.4"
                opacity="0.72"
              />
            </g>
          </svg>
          {/* Contrast scrim so upper typography stays razor-sharp */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#070D17]/80 via-[#0B131E]/40 to-transparent"
          />

          {/* Top Content */}
          <div className="relative z-10 pr-6">
            <div>
              <img
                src="/krikbuzz-logo-dark.png"
                alt="Krikbuzz"
                className="h-10 w-auto select-none"
                draggable={false}
              />
              <span className="mt-2.5 inline-block rounded-[4px] bg-[#991B1B]/85 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.14em] text-white">
                Live Access
              </span>
            </div>

            <h3 className="mt-9 text-[30px] font-extrabold leading-[1.12] tracking-tight text-white">
              Live
              <br />
              Cricket
              <br />
              Experience
            </h3>

            <div className="mt-4 h-[3px] w-10 rounded-full bg-[#DC2626]" aria-hidden="true" />

            <ul className="mt-6 space-y-3.5 text-[13.5px] font-medium text-slate-100">
              <li className="flex items-center gap-3">
                <PlayCircle className="h-[18px] w-[18px] shrink-0 text-white/90" aria-hidden="true" />
                <span>Live Match Updates</span>
              </li>
              <li className="flex items-center gap-3">
                <BarChart2 className="h-[18px] w-[18px] shrink-0 text-white/90" aria-hidden="true" />
                <span>Over Predictions</span>
              </li>
              <li className="flex items-center gap-3">
                <MessageSquare className="h-[18px] w-[18px] shrink-0 text-white/90" aria-hidden="true" />
                <span>Fan Chat</span>
              </li>
              <li className="flex items-center gap-3">
                <Sparkles className="h-[18px] w-[18px] shrink-0 text-white/90" aria-hidden="true" />
                <span>Ask AI</span>
              </li>
            </ul>
          </div>

          {/* Curved Wave + Crimson Accent Ribbon separating left & right panels */}
          <svg
            viewBox="0 0 96 600"
            preserveAspectRatio="none"
            aria-hidden="true"
            className="pointer-events-none absolute -right-px inset-y-0 z-20 h-full w-[76px]"
          >
            {/* Crimson tapered ribbon beneath the white/dark curve */}
            <path
              d="M96 0 L76 0 C40 90, 56 260, 40 390 C28 490, 12 555, 0 600 L96 600 Z"
              fill="#B91C1C"
            />
            {/* Right panel surface wave (light mode white, dark mode #161B22) */}
            <path
              d="M96 0 L84 0 C48 92, 66 258, 52 388 C42 486, 30 552, 16 600 L96 600 Z"
              className="fill-white dark:fill-[#161B22]"
            />
          </svg>
        </div>

        {/* Right Form Panel */}
        <div className="relative flex flex-col justify-center bg-white px-7 py-8 dark:bg-[#161B22] sm:px-10 sm:py-10">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="absolute right-4 top-4 flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-slate-600 transition hover:bg-slate-200 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#DC2626] dark:bg-[#21262D] dark:text-slate-300 dark:hover:bg-[#30363D] dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>

          {/* Mobile-only brand mark */}
          <div className="mb-4 flex items-center gap-2 md:hidden">
            <img
              src="/krikbuzz-logo-light.png"
              alt="Krikbuzz"
              className="h-7 w-auto select-none dark:hidden"
              draggable={false}
            />
            <img
              src="/krikbuzz-logo-dark.png"
              alt="Krikbuzz"
              className="hidden h-7 w-auto select-none dark:block"
              draggable={false}
            />
            <span className="rounded-[4px] bg-[#DC2626] px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-wider text-white">
              Live Access
            </span>
          </div>

          {/* Pill Segmented Switcher */}
          <div
            role="tablist"
            aria-label="Authentication mode"
            className="mt-2 grid grid-cols-2 rounded-full border border-slate-200 bg-slate-50 p-1 dark:border-[#30363D] dark:bg-[#0D1117]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={!isSignup}
              onClick={() => switchMode("login")}
              className={`flex items-center justify-center gap-1.5 rounded-full py-2 text-[13px] font-semibold transition focus-visible:outline-none ${
                !isSignup
                  ? "bg-[#C81E24] text-white shadow-sm"
                  : "text-slate-700 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white"
              }`}
            >
              <UserIcon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Sign In</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={isSignup}
              onClick={() => switchMode("signup")}
              className={`flex items-center justify-center gap-1.5 rounded-full py-2 text-[13px] font-semibold transition focus-visible:outline-none ${
                isSignup
                  ? "bg-[#C81E24] text-white shadow-sm"
                  : "text-slate-700 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white"
              }`}
            >
              <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Create Account</span>
            </button>
          </div>

          {/* Heading */}
          <div className="mt-7">
            <h2
              id="auth-modal-title"
              className="text-[26px] font-extrabold leading-tight tracking-tight text-[#111827] dark:text-[#F8FAFC]"
            >
              {isSignup ? "Create Your Account" : "Welcome Back!"}
            </h2>
            <p className="mt-1 text-[13.5px] text-[#64748B] dark:text-[#94A3B8]">
              {isSignup
                ? "Join live match predictions, fan chat, and AI Q&A."
                : "Sign in to continue your cricket journey."}
            </p>
          </div>

          {/* Form */}
          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            {isSignup && (
              <div>
                <label
                  htmlFor="auth-name"
                  className="mb-1.5 block text-[12.5px] font-bold text-[#1E293B] dark:text-[#E2E8F0]"
                >
                  Display Name
                </label>
                <div className="relative">
                  <UserIcon
                    className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                    aria-hidden="true"
                  />
                  <input
                    ref={firstInputRef}
                    id="auth-name"
                    type="text"
                    required
                    minLength={1}
                    autoComplete="name"
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      if (error) setError(null);
                    }}
                    placeholder="Your display name"
                    className="h-11 w-full rounded-xl border border-slate-200 bg-white pl-10 pr-3.5 text-sm text-[#111827] placeholder-slate-400 transition focus:border-[#C81E24] focus:outline-none focus:ring-2 focus:ring-[#C81E24]/15 dark:border-[#30363D] dark:bg-[#0D1117] dark:text-[#F8FAFC] dark:placeholder-[#64748B] dark:focus:border-[#EF4444]"
                  />
                </div>
              </div>
            )}

            <div>
              <label
                htmlFor="auth-email"
                className="mb-1.5 block text-[12.5px] font-bold text-[#1E293B] dark:text-[#E2E8F0]"
              >
                Email Address
              </label>
              <div className="relative">
                <Mail
                  className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  ref={!isSignup ? firstInputRef : undefined}
                  id="auth-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder="fan@example.com"
                  className="h-11 w-full rounded-xl border border-slate-200 bg-white pl-10 pr-3.5 text-sm text-[#111827] placeholder-slate-400 transition focus:border-[#C81E24] focus:outline-none focus:ring-2 focus:ring-[#C81E24]/15 dark:border-[#30363D] dark:bg-[#0D1117] dark:text-[#F8FAFC] dark:placeholder-[#64748B] dark:focus:border-[#EF4444]"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="auth-password"
                className="mb-1.5 block text-[12.5px] font-bold text-[#1E293B] dark:text-[#E2E8F0]"
              >
                Password
              </label>
              <div className="relative">
                <Lock
                  className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  id="auth-password"
                  type={showPassword ? "text" : "password"}
                  required
                  minLength={isSignup ? 6 : 1}
                  autoComplete={isSignup ? "new-password" : "current-password"}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder={isSignup ? "Minimum 6 characters" : "Enter your password"}
                  className="h-11 w-full rounded-xl border border-slate-200 bg-white pl-10 pr-11 text-sm text-[#111827] placeholder-slate-400 transition focus:border-[#C81E24] focus:outline-none focus:ring-2 focus:ring-[#C81E24]/15 dark:border-[#30363D] dark:bg-[#0D1117] dark:text-[#F8FAFC] dark:placeholder-[#64748B] dark:focus:border-[#EF4444]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute right-3 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-slate-400 transition hover:text-slate-700 dark:hover:text-slate-200"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {!isSignup && (
              <div className="flex items-center justify-between pt-0.5 text-[12.5px]">
                <label className="flex cursor-pointer items-center gap-2 text-slate-600 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-[#C81E24] accent-[#C81E24] focus:ring-[#C81E24] dark:border-[#30363D] dark:bg-[#0D1117]"
                  />
                  <span>Remember me</span>
                </label>
                <span className="text-[12px] font-medium text-slate-400 dark:text-slate-500">
                  Email sign-in
                </span>
              </div>
            )}

            {error && (
              <p
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-[#B91C1C] dark:border-[#EF4444]/30 dark:bg-[#EF4444]/10 dark:text-[#FCA5A5]"
              >
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="mt-2 flex h-12 w-full items-center justify-center gap-2 rounded-full bg-[#C81E24] text-[15px] font-bold text-white transition hover:bg-[#A6171C] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C81E24] focus-visible:ring-offset-2 disabled:opacity-60 dark:focus-visible:ring-offset-[#161B22]"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : null}
              <span>
                {submitting
                  ? isSignup
                    ? "Creating Account…"
                    : "Signing In…"
                  : isSignup
                    ? "Create Account"
                    : "Sign In"}
              </span>
              {!submitting && <ArrowRight className="h-4 w-4" aria-hidden="true" />}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
