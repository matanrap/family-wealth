"use client";
import * as React from "react";

type MotionPref = "system" | "on" | "off";
const Ctx = React.createContext<{ reduced: boolean; pref: MotionPref; setPref: (p: MotionPref) => void }>({ reduced: false, pref: "system", setPref: () => {} });

/** Reduced-motion: system preference unless the user overrides it in settings ("on" = reduce, "off" = full motion). */
export function MotionProvider({ children }: { children: React.ReactNode }) {
  const [pref, setPrefState] = React.useState<MotionPref>("system");
  const [sys, setSys] = React.useState(false);
  React.useEffect(() => {
    setPrefState((localStorage.getItem("fw_motion") as MotionPref) || "system");
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setSys(mq.matches);
    const on = () => setSys(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  const reduced = pref === "on" || (pref === "system" && sys);
  React.useEffect(() => {
    document.documentElement.classList.toggle("reduce-motion", pref === "on");
    document.documentElement.classList.toggle("motion-force", pref === "off");
  }, [pref]);
  const setPref = (p: MotionPref) => { localStorage.setItem("fw_motion", p); setPrefState(p); };
  return <Ctx.Provider value={{ reduced, pref, setPref }}>{children}</Ctx.Provider>;
}

export const useMotion = () => React.useContext(Ctx);

type Theme = "dark" | "light";
const ThemeCtx = React.createContext<{ theme: Theme; toggle: () => void; setTheme: (t: Theme) => void }>({ theme: "dark", toggle: () => {}, setTheme: () => {} });

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = React.useState<Theme>("dark");
  React.useEffect(() => { setThemeState(document.documentElement.classList.contains("dark") ? "dark" : "light"); }, []);
  const setTheme = (t: Theme) => {
    const el = document.documentElement;
    el.classList.add("theme-transition");
    el.classList.toggle("dark", t === "dark");
    localStorage.setItem("fw_theme", t);
    setThemeState(t);
    window.setTimeout(() => el.classList.remove("theme-transition"), 450);
  };
  return <ThemeCtx.Provider value={{ theme, setTheme, toggle: () => setTheme(theme === "dark" ? "light" : "dark") }}>{children}</ThemeCtx.Provider>;
}
export const useTheme = () => React.useContext(ThemeCtx);
