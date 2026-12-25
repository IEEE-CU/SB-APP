import { Link } from "react-router-dom";
import { ArrowRight, Check, Moon, Sun } from "lucide-react";
import { useAuthStore } from "@/store/authStore";
import { useThemeStore } from "@/store/themeStore";
import { BEFORE_AFTER } from "@/components/landing/data";
import { TermBoard, TermBoardCompact } from "@/components/landing/TermBoard";
import { PositionLens } from "@/components/landing/PositionLens";
import { HeroApp } from "@/components/landing/HeroApp";
import { Modules } from "@/components/landing/Modules";

export default function LandingPage() {
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const { darkMode, toggleDarkMode } = useThemeStore();
  const entry = isAuthenticated ? "/dashboard" : "/login";
  const entryLabel = isAuthenticated ? "Open dashboard" : "Sign in";
  const glow =
    "bg-[radial-gradient(ellipse_70%_60%_at_50%_0%,rgba(0,98,155,0.16),transparent_70%)]";

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <header className="sticky top-0 z-10 border-b border-hairline bg-canvas/90 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-8">
          <Link to="/" className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary text-body-sm font-semibold text-on-primary">
              IE
            </span>
            <span className="text-[16px] font-semibold">IEEE Campus Hub</span>
          </Link>
          <nav className="hidden items-center gap-1 md:flex">
            {[
              ["Features", "#features"],
              ["Access", "#access"],
              ["Why a hub", "#why"],
            ].map(([label, href]) => (
              <a
                key={href}
                href={href}
                className="rounded-full px-4 py-2 text-body-sm text-ink-secondary hover:bg-surface-hover hover:text-ink"
              >
                {label}
              </a>
            ))}
          </nav>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleDarkMode}
              className="rounded-full p-2.5 text-ink-secondary hover:bg-surface-hover hover:text-ink"
              title="Toggle theme"
              aria-label="Toggle theme"
            >
              {darkMode ? <Sun size={16} /> : <Moon size={16} />}
            </button>
            <Link
              to={entry}
              className="inline-flex h-10 items-center rounded-full bg-primary px-5 text-body-sm font-semibold text-on-primary hover:opacity-90"
            >
              {entryLabel}
            </Link>
          </div>
        </div>
      </header>

      <main>
        <section className={glow}>
          <div className="mx-auto max-w-6xl px-4 pb-8 pt-6 text-center sm:px-8 sm:pb-12 sm:pt-14">
            <h1 className="mx-auto max-w-4xl text-balance text-[34px] font-bold leading-[1.08] tracking-tight sm:text-[56px]">
              Your branch&apos;s work,{" "}
              <span className="text-primary">one workspace per unit</span>
            </h1>
            <p className="mx-auto mt-3 max-w-2xl text-[16px] leading-relaxed text-ink-secondary sm:mt-4 sm:text-[19px]">
              Events, reports, tasks and chat for every IEEE society, chapter
              and affinity group, with access that follows each officer&apos;s
              term.
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-3 sm:mt-6">
              <Link
                to={entry}
                className="inline-flex h-11 items-center gap-2 rounded-full bg-primary px-6 text-[15px] font-semibold text-on-primary hover:opacity-90 sm:h-12 sm:px-7"
              >
                {entryLabel}
                <ArrowRight size={16} />
              </Link>
              <a
                href="#features"
                className="inline-flex h-11 items-center rounded-full border border-ink-faint bg-surface px-6 text-[15px] font-semibold hover:bg-surface-hover sm:h-12 sm:px-7"
              >
                See how it works
              </a>
            </div>
            <p className="mt-2.5 text-body-sm text-ink-muted sm:mt-3">
              Accounts are issued by your branch administrators.
            </p>
            <div className="mt-6 text-left sm:mt-8">
              <HeroApp />
            </div>
          </div>
        </section>

        <section id="features" className="scroll-mt-16">
          <div className="mx-auto max-w-6xl px-4 py-10 sm:px-8 sm:py-20">
            <h2 className="text-center text-[28px] font-bold tracking-tight sm:text-[44px]">
              Everything a <span className="text-primary">unit</span> needs
            </h2>
            <p className="mx-auto mt-2.5 max-w-xl text-center text-[15px] text-ink-secondary sm:mt-3 sm:text-[16px]">
              Each module works on its own or together with the rest of the
              unit&apos;s workspace.
            </p>
            <div className="mt-6 sm:mt-10">
              <Modules />
            </div>
          </div>
        </section>

        <section
          id="access"
          className="scroll-mt-16 border-t border-hairline bg-canvas-soft"
        >
          <div className="mx-auto max-w-6xl px-4 py-10 sm:px-8 sm:py-20">
            <h2 className="text-center text-[28px] font-bold tracking-tight sm:text-[44px]">
              Access that ends when the{" "}
              <span className="text-primary">term</span> does
            </h2>
            <p className="mx-auto mt-2.5 max-w-2xl text-center text-[15px] text-ink-secondary sm:mt-3 sm:text-[16px]">
              Officers are appointed for a dated term and approved by the
              faculty advisor. When the term ends, so does their access.
            </p>
            <div className="mt-6 sm:mt-10">
              <TermBoard />
              <TermBoardCompact />
            </div>
            <h3 className="mt-10 text-center text-[22px] font-semibold sm:mt-16 sm:text-[24px]">
              Open it as a position
            </h3>
            <p className="mx-auto mt-1.5 max-w-xl text-center text-[15px] text-ink-secondary sm:mt-2">
              Pick a position to see what that officer gets in their own unit.
              Officers of several units switch between them.
            </p>
            <div className="mt-4 sm:mt-6">
              <PositionLens />
            </div>
          </div>
        </section>

        <section id="why" className="scroll-mt-16 border-t border-hairline">
          <div className="mx-auto max-w-6xl px-4 py-10 sm:px-8 sm:py-20">
            <h2 className="text-center text-[28px] font-bold tracking-tight sm:text-[44px]">
              Replace the paper trail
            </h2>
            <div className="mt-6 overflow-hidden rounded-2xl border border-hairline sm:mt-10">
              <div className="grid grid-cols-2 bg-canvas-soft text-body-sm font-semibold">
                <p className="px-3.5 py-2.5 text-ink-muted sm:px-5 sm:py-3">
                  Before
                </p>
                <p className="px-3.5 py-2.5 text-primary sm:px-5 sm:py-3">
                  With the hub
                </p>
              </div>
              {BEFORE_AFTER.map((row) => (
                <div
                  key={row.before}
                  className="grid grid-cols-2 border-t border-hairline"
                >
                  <p className="px-3.5 py-3 text-[14px] text-ink-secondary sm:px-5 sm:py-4 sm:text-[15px]">
                    {row.before}
                  </p>
                  <p className="flex gap-2 border-l border-hairline px-3.5 py-3 text-[14px] font-medium sm:gap-2.5 sm:px-5 sm:py-4 sm:text-[15px]">
                    <Check size={17} className="mt-0.5 shrink-0 text-primary" />
                    {row.after}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className={`border-t border-hairline ${glow}`}>
          <div className="mx-auto max-w-3xl px-4 py-12 text-center sm:px-8 sm:py-24">
            <h2 className="text-balance text-[28px] font-bold tracking-tight sm:text-[48px]">
              Run your unit&apos;s year in one place
            </h2>
            <p className="mt-2.5 text-[15px] text-ink-secondary sm:mt-3 sm:text-[16px]">
              Sign in with the account your branch gave you.
            </p>
            <Link
              to={entry}
              className="mt-5 inline-flex h-11 items-center gap-2 rounded-full bg-primary px-7 text-[15px] font-semibold text-on-primary hover:opacity-90 sm:mt-8 sm:h-12 sm:px-8"
            >
              {entryLabel}
              <ArrowRight size={16} />
            </Link>
          </div>
        </section>
      </main>

      <footer className="border-t border-hairline bg-canvas-soft">
        <div className="mx-auto grid max-w-6xl gap-6 px-4 py-8 sm:gap-8 sm:px-8 sm:py-12 md:grid-cols-[2fr_1fr_1fr]">
          <div>
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary text-body-sm font-semibold text-on-primary">
                IE
              </span>
              <span className="text-[16px] font-semibold">IEEE Campus Hub</span>
            </div>
            <p className="mt-3 max-w-xs text-body-sm text-ink-secondary">
              A workspace for student branches and engineering societies.
            </p>
          </div>
          <div>
            <p className="text-caption font-semibold tracking-wide text-ink-muted">
              PRODUCT
            </p>
            <ul className="mt-3 space-y-2 text-body-sm text-ink-secondary">
              <li>
                <a href="#features" className="hover:text-ink">
                  Features
                </a>
              </li>
              <li>
                <a href="#access" className="hover:text-ink">
                  Access
                </a>
              </li>
              <li>
                <a href="#why" className="hover:text-ink">
                  Why a hub
                </a>
              </li>
            </ul>
          </div>
          <div>
            <p className="text-caption font-semibold tracking-wide text-ink-muted">
              ACCOUNT
            </p>
            <ul className="mt-3 space-y-2 text-body-sm text-ink-secondary">
              <li>
                <Link to={entry} className="hover:text-ink">
                  {entryLabel}
                </Link>
              </li>
            </ul>
          </div>
        </div>
      </footer>
    </div>
  );
}
