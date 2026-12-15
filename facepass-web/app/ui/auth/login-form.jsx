"use client";

import {
  EnvelopeIcon,
  EyeIcon,
  EyeSlashIcon,
  LockClosedIcon,
} from "@heroicons/react/20/solid";
import { ArrowLeft } from "lucide-react";
import { useState } from "react";
import Link from "next/link";
import CPLogo from "../CPLogo";
import { montserrat } from "../fonts";
import { ClipLoader } from "react-spinners";
import { useLoginsMutation } from "../../lib/api/authApi";
import { useAppDispatch } from "@/app/lib/hooks";
import Cookies from "js-cookie";
import { login } from "../../lib/features/user/userStore";
import { REFRESH_TOKEN_KEY } from "../../lib/api/apiSlice";
import { useRouter } from "next/navigation";
import { toast } from "react-toastify";

export default function LoginForm() {
  const [show, setShow] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const [loginMutation, { isLoading, error: apiError }] = useLoginsMutation();

  const dispatch = useAppDispatch();
  const router = useRouter();

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      const response = await loginMutation({ email, password }).unwrap();
      const user = response.user || {};
      const accessToken = response?.tokens?.access || response.access_token;
      const refreshToken =
        response?.tokens?.refresh || response?.tokens?.refresh_token_cookie;
      const mustChange = Boolean(user.must_change_password);

      if (!accessToken) {
        throw { data: { error: "Sign-in succeeded but the server returned no token." } };
      }

      dispatch(
        login({
          id: user.id,
          name: user.name || user.username,
          access_token: accessToken,
          email: user.email,
          profile_url: user.profile_url || user.profile?.profile_image,
          role: user.role,
          can_access_admin: Boolean(user.can_access_admin),
          must_change_password: mustChange,
          isLoggedIn: true,
        })
      );

      if (refreshToken) {
        // Kept in localStorage so the API can refresh without the cross-site
        // cookie; the cookie below is only useful for same-origin clients.
        try {
          window.localStorage.setItem(REFRESH_TOKEN_KEY, refreshToken);
        } catch {
          /* private mode */
        }
        Cookies.set("refresh_token_cookies", refreshToken, {
          expires: 7,
          secure: true,
          sameSite: "strict",
        });
      }

      if (mustChange) {
        toast.info("Security requirement: Please update your temporary password to continue.");
        router.push("/change-password");
      } else if (
        ["admin", "super_admin", "superuser", "academics", "support"].includes(
          user.role
        )
      ) {
        toast.success("Signed in as Administrator.");
        router.push("/admin");
      } else {
        toast.success("Signed in. Welcome back.");
        router.push("/lecturer");
      }
    } catch (err) {
      console.error(err);
      const errorMessage = err?.data?.error || "Login failed. Please verify your credentials.";
      toast.error(errorMessage);
    }
  };

  return (
    <div className="flex items-center justify-center w-full sm:px-4">
      <div className="w-full max-w-md">
        {/* Top Back Navigation */}
        <div className="mb-5 sm:mb-6 flex flex-wrap items-center justify-between gap-2">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-blue-600 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back
          </Link>
        </div>

        {/* Auth Card */}
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-sm p-5 sm:p-8 md:p-10">
          {/* Logo */}
          <div className="mb-5 sm:mb-6">
            <CPLogo href={null} />
          </div>

          {/* Header */}
          <div className="mb-6 sm:mb-7">
            <h1 className={`${montserrat.className} text-xl sm:text-2xl font-bold tracking-tight text-slate-900`}>
              Sign in
            </h1>
            <p className="mt-1.5 text-xs sm:text-sm text-slate-600 leading-relaxed">
              Use your university email and password.
            </p>
          </div>

          {/* Form */}
          <form className="space-y-4 sm:space-y-5" onSubmit={handleSubmit}>
            <div>
              <label
                htmlFor="email"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-700"
              >
                Institutional Email
              </label>
              <div className="relative">
                <EnvelopeIcon className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  className={`peer block w-full rounded-xl border bg-slate-50/50 py-3 sm:py-2.5 pl-10 pr-4 text-base sm:text-sm text-slate-900 placeholder-slate-400 transition focus:bg-white focus:outline-none focus:ring-2 ${
                    apiError
                      ? "border-rose-500 focus:border-rose-600 focus:ring-rose-500/15"
                      : "border-slate-200 focus:border-blue-500 focus:ring-blue-500/15"
                  }`}
                  id="email"
                  type="email"
                  name="email"
                  autoComplete="email"
                  placeholder="lecturer@university.edu"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label
                  htmlFor="password"
                  className="block text-xs font-semibold uppercase tracking-wider text-slate-700"
                >
                  Password
                </label>
                <span className="text-xs font-medium text-slate-400">
                  Ask your admin to reset
                </span>
              </div>
              <div className="relative">
                <LockClosedIcon className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <button
                  type="button"
                  onClick={() => setShow(!show)}
                  aria-label={show ? "Hide password" : "Show password"}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-600 focus:outline-none"
                >
                  {show ? (
                    <EyeIcon className="h-4 w-4" />
                  ) : (
                    <EyeSlashIcon className="h-4 w-4" />
                  )}
                </button>
                <input
                  className={`peer block w-full rounded-xl border bg-slate-50/50 py-3 sm:py-2.5 pl-10 pr-10 text-base sm:text-sm text-slate-900 placeholder-slate-400 transition focus:bg-white focus:outline-none focus:ring-2 ${
                    apiError
                      ? "border-rose-500 focus:border-rose-600 focus:ring-rose-500/15"
                      : "border-slate-200 focus:border-blue-500 focus:ring-blue-500/15"
                  }`}
                  id="password"
                  type={show ? "text" : "password"}
                  name="password"
                  autoComplete="current-password"
                  placeholder="••••••••••••"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>

              {apiError && (
                <p className="mt-2 text-xs font-medium text-rose-600 flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-rose-600 inline-block" />
                  {apiError?.data?.error || "Invalid institutional credentials"}
                </p>
              )}
            </div>

            <div className="pt-1">
              <button
                type="submit"
                disabled={isLoading}
                className={`w-full min-h-[44px] flex justify-center items-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold text-white shadow-md shadow-blue-500/20 transition-all ${
                  isLoading
                    ? "bg-slate-400 cursor-not-allowed"
                    : "bg-blue-500 hover:bg-blue-600"
                }`}
              >
                {isLoading ? (
                  <>
                    <ClipLoader color="#fff" size={16} />
                    <span>Signing in...</span>
                  </>
                ) : (
                  "Sign in"
                )}
              </button>
            </div>
          </form>

          {/* Footer note */}
          <div className="mt-6 pt-5 border-t border-slate-100 text-center">
            <p className="text-xs text-slate-500">
              Accounts are created by your university.
            </p>
          </div>
        </div>

        {/* Mobile strip */}
        <div className="mt-4 lg:hidden rounded-xl bg-blue-500 border border-blue-600 p-3.5 text-blue-50 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
            <span className="text-[11px] font-medium truncate">
              CoursePass · FacePass
            </span>
          </div>
          <span className="text-[10px] font-bold text-blue-50 uppercase tracking-wider shrink-0">
            SECURE
          </span>
        </div>
      </div>
    </div>
  );
}
