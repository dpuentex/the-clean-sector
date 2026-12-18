import "../styles/footer.css";
import tcsLogo from "../assets/logos/The Clean Sector Racing Logo-1.png";

const navigation = [
  { name: "Home", href: "/" },
  { name: "About", href: "#about" },
  { name: "Team", href: "#team" },
  { name: "Racing", href: "#racing" },
  { name: "Results", href: "#results" },
];

const socials = [
  {
    name: "YouTube",
    href: "https://www.youtube.com/@TheCleanSector",
  },
  {
    name: "Instagram",
    href: "https://www.instagram.com/thecleansector/",
  },
  {
    name: "TikTok",
    href: "https://www.tiktok.com/@thecleansector",
  },
];

function Footer() {
  return (
    <footer className="footer" id="media">
      <div className="footer-content">
        <div className="footer-brand">
          <a href="/">
            <img src={tcsLogo} alt="The Clean Sector" className="footer-logo" />
          </a>

          <p className="footer-motto">KEEP IT CLEAN.</p>

          <p className="footer-description">Independent sim racing team.</p>
        </div>

        <nav className="footer-links" aria-label="Footer navigation">
          <h3>EXPLORE</h3>

          {navigation.map((link) => (
            <a key={link.name} href={link.href}>
              {link.name}
            </a>
          ))}
        </nav>

        <div className="footer-links">
          <h3>FOLLOW US</h3>

          {socials.map((social) => (
            <a
              key={social.name}
              href={social.href}
              target="_blank"
              rel="noopener noreferrer"
            >
              {social.name}
            </a>
          ))}
        </div>
      </div>

      <div className="footer-bottom">
        <p className="footer-disclaimer">
          The Clean Sector is an independent sim racing team and is not
          affiliated with, sponsored by, or endorsed by Porsche AG or iRacing.
        </p>

        <p className="footer-copyright">
          © {new Date().getFullYear()} The Clean Sector. All rights reserved.
        </p>
      </div>
    </footer>
  );
}

export default Footer;
