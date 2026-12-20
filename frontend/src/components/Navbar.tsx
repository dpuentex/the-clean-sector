import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import "../styles/navbar.css";
import tcsLogo from "../assets/logos/The Clean Sector Racing Logo-1.png";

const links = [
  { label: "Home", href: "#", selector: ".hero" },
  { label: "Calendar", href: "#calendar", selector: "#calendar" },
  { label: "Garage", href: "#garage", selector: "#garage" },
  { label: "Team", href: "#team", selector: "#team" },
  { label: "Media", href: "#media", selector: "#media" },
] as const;

function Navbar() {
  const [active, setActive] = useState<string>("#");
  const [visibleLinks, setVisibleLinks] =
    useState<readonly (typeof links)[number][]>(links);
  const [scrolled, setScrolled] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const shellRef = useRef<HTMLElement>(null);
  const menuRef = useRef<HTMLButtonElement>(null);
  const openRef = useRef(false);

  useEffect(() => {
    let frame = 0;
    let lastY = Math.max(0, window.scrollY);
    let direction = 0;
    let travel = 0;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const mobile = window.matchMedia("(max-width: 780px)");

    const sections = () =>
      links
        .map((link) => ({
          ...link,
          element: document.querySelector<HTMLElement>(link.selector),
        }))
        .filter((section) => section.element !== null || section.href === "#");

    function update() {
      frame = 0;
      const y = Math.max(0, window.scrollY);
      const delta = y - lastY;
      const nextDirection = Math.sign(delta);
      const shellHeight = shellRef.current?.offsetHeight ?? 80;
      setScrolled(y > 28);
      const marker = Math.min(window.innerHeight * 0.35, shellHeight + 45);
      let current: string = "#";
      let closest = -Infinity;
      for (const link of sections()) {
        if (!link.element) continue;
        const top = link.element.getBoundingClientRect().top;
        if (top <= marker && top >= closest) {
          closest = top;
          current = link.href;
        }
      }
      setActive(current);

      if (nextDirection && nextDirection !== direction) {
        direction = nextDirection;
        travel = 0;
      }
      travel += Math.abs(delta);
      // Never hide an open mobile menu or trap keyboard focus offscreen.
      if (
        openRef.current ||
        reduced.matches ||
        y < 90 ||
        (shellRef.current &&
          shellRef.current.contains(document.activeElement) &&
          document.activeElement?.matches(":focus-visible"))
      ) {
        setHidden(false);
      } else if (travel > 28 && y > shellHeight + 24 && direction > 0) {
        setHidden(true);
      } else if (travel > 12 && direction < 0) {
        setHidden(false);
      }
      lastY = y;
    }

    function schedule() {
      if (!frame) frame = requestAnimationFrame(update);
    }
    function resize() {
      if (!mobile.matches && openRef.current) {
        openRef.current = false;
        setMenuOpen(false);
      }
      schedule();
    }
    function refreshTargets() {
      const present = sections().map(({ href }) => href);
      setVisibleLinks((prev) => {
        const next = links.filter((link) => present.includes(link.href));
        return prev.length === next.length &&
          prev.every((link, i) => link.href === next[i].href)
          ? prev
          : next;
      });
      schedule();
    }

    refreshTargets();
    update();
    // Calendar data and other sections may mount after the initial render.
    const main = document.querySelector("main");
    const observer = main ? new MutationObserver(refreshTargets) : null;
    if (main) observer?.observe(main, { childList: true, subtree: true });
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", resize);
    window.addEventListener("hashchange", schedule);
    reduced.addEventListener("change", schedule);
    mobile.addEventListener("change", resize);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      observer?.disconnect();
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", resize);
      window.removeEventListener("hashchange", schedule);
      reduced.removeEventListener("change", schedule);
      mobile.removeEventListener("change", resize);
    };
  }, []);

  function closeMenu() {
    openRef.current = false;
    setMenuOpen(false);
  }

  function toggleMenu() {
    const next = !openRef.current;
    openRef.current = next;
    setMenuOpen(next);
    setHidden(false);
  }

  return (
    <header
      ref={shellRef}
      className={`tcs-nav-shell${scrolled ? " is-scrolled" : ""}${hidden && !menuOpen ? " is-hidden" : ""}${menuOpen ? " is-menu-open" : ""}`}
      onKeyDown={(event) => {
        if (event.key === "Escape" && menuOpen) {
          closeMenu();
          menuRef.current?.focus();
        }
      }}
      onFocusCapture={() => setHidden(false)}
    >
      <div className="navbar">
        <a
          href="#"
          className="navbar-logo"
          aria-label="The Clean Sector — Home"
          onClick={closeMenu}
        >
          <img src={tcsLogo} alt="The Clean Sector" />
        </a>
        <nav
          id="tcs-public-navigation"
          className="navbar-links"
          aria-label="Main navigation"
        >
          {visibleLinks.map((link) => (
            <a
              key={link.href}
              href={link.href}
              onClick={closeMenu}
              aria-current={active === link.href ? "location" : undefined}
              className={active === link.href ? "is-active" : ""}
            >
              {link.label}
            </a>
          ))}
        </nav>
        <div className="tcs-nav-actions">
          <Link to="/login" className="driver-login" onClick={closeMenu}>
            Pit Wall <span aria-hidden="true">↗</span>
          </Link>
          <button
            ref={menuRef}
            className="tcs-nav-menu"
            type="button"
            aria-expanded={menuOpen}
            aria-controls="tcs-public-navigation"
            aria-label={menuOpen ? "Close navigation" : "Open navigation"}
            onClick={toggleMenu}
          >
            <span aria-hidden="true" />
            <span aria-hidden="true" />
          </button>
        </div>
      </div>
    </header>
  );
}

export default Navbar;
