import { Outlet } from "react-router-dom";
import { useThemeStore } from "@/store/themeStore";
import { Sun, Moon } from "lucide-react";

export default function AuthLayout() {
  const { darkMode, toggleDarkMode } = useThemeStore();

  return (
    <div className="min-h-screen bg-canvas-soft flex flex-col items-center justify-center p-4 relative">
      <button
        type="button"
        onClick={toggleDarkMode}
        className="absolute top-4 right-4 p-2 rounded-md bg-surface border border-hairline text-ink-secondary hover:text-ink"
        title="Toggle theme"
        aria-label="Toggle theme"
      >
        {darkMode ? <Sun size={18} /> : <Moon size={18} />}
      </button>

      <div className="w-full max-w-md">
        <div className="text-center mb-6 flex flex-col items-center">
          <div className="w-10 h-10 rounded-md bg-primary flex items-center justify-center text-on-primary font-semibold text-caption mb-3">
            IEEE
          </div>
          <h1 className="text-title text-ink">IEEE Campus Hub</h1>
          <p className="text-body-sm text-ink-muted mt-1">
            Student branches & engineering societies
          </p>
        </div>
        <div className="bg-surface border border-hairline rounded-md p-6">
          <Outlet />
        </div>
      </div>
    </div>
  );
}
