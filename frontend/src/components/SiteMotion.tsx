import { useEffect } from "react";
import { useLocation } from "react-router";
import "../styles/site-motion.css";

// Animate content, never a sticky container or its ancestors.
const excluded =
  ".hero, #garage, #calendar, .tcs-garage, .tcs-calendar, .tcs-journey";
const contentSelectors = [
  ".about-content",
  ".about-copy",
  ".about-text",
  ".about-header",
  ".about-stat",
  ".stat-card",
  ".driver-card",
  ".drivers-header",
  ".team-header",
  ".result-card",
  ".results-header",
  ".race-content",
  "h2",
].join(", ");

export default function SiteMotion() {
  const { pathname } = useLocation();

  useEffect(() => {
    const root = document.documentElement;
    const publicPage = pathname === "/";
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    root.dataset.tcsMotion = publicPage ? "public" : "workspace";

    if (!publicPage) {
      return () => {
        delete root.dataset.tcsMotion;
      };
    }

    const main = document.querySelector<HTMLElement>("main");
    const targets = new Set<HTMLElement>();
    let observer: IntersectionObserver | undefined;
    let mutation: MutationObserver | undefined;
    let frame = 0;

    function reveal(element: HTMLElement) {
      element.classList.remove("tcs-reveal-pending");
      element.classList.add("tcs-reveal-entered");
      observer?.unobserve(element);
    }

    function register() {
      frame = 0;
      if (!main || !observer || reduced.matches) return;
      main
        .querySelectorAll<HTMLElement>(contentSelectors)
        .forEach((element) => {
          if (targets.has(element) || element.closest(excluded)) return;
          // A heading inside a candidate wrapper should not animate twice.
          if (element.parentElement?.closest(contentSelectors)) return;
          if (element.querySelector(excluded)) return;
          // Guard against animation on hidden tabs or zero-size markup.
          const rect = element.getBoundingClientRect();
          if (!rect.width || !rect.height) return;
          targets.add(element);
          // Deep links and already-visible content must never flash or disappear.
          if (rect.top <= window.innerHeight) return;
          element.style.setProperty(
            "--tcs-reveal-delay",
            `${Math.min(160, (Array.from(element.parentElement?.children ?? []).indexOf(element) % 4) * 45)}ms`,
          );
          element.classList.add("tcs-reveal-pending");
          observer?.observe(element);
        });
    }

    function schedule() {
      if (!frame) frame = requestAnimationFrame(register);
    }

    function setup() {
      if (!main || reduced.matches || !("IntersectionObserver" in window))
        return;
      observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (entry.isIntersecting) reveal(entry.target as HTMLElement);
          }
        },
        { threshold: 0, rootMargin: "0px 0px 30px 0px" },
      );
      mutation = new MutationObserver(schedule);
      mutation.observe(main, { childList: true, subtree: true });
      register();
    }

    function reset() {
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      observer?.disconnect();
      mutation?.disconnect();
      observer = undefined;
      mutation = undefined;
      targets.forEach((element) => {
        element.classList.remove("tcs-reveal-pending", "tcs-reveal-entered");
        element.style.removeProperty("--tcs-reveal-delay");
      });
      targets.clear();
    }

    function motionChanged() {
      reset();
      setup();
    }

    function onFocus(event: FocusEvent) {
      if (!(event.target instanceof HTMLElement)) return;
      const pending = event.target.closest<HTMLElement>(".tcs-reveal-pending");
      if (pending) reveal(pending);
    }

    setup();
    reduced.addEventListener("change", motionChanged);
    document.addEventListener("focusin", onFocus);
    return () => {
      reset();
      reduced.removeEventListener("change", motionChanged);
      document.removeEventListener("focusin", onFocus);
      delete root.dataset.tcsMotion;
    };
  }, [pathname]);

  return null;
}
