import "../styles/navbar.css";
import tcsLogo from "../assets/logos/The Clean Sector Racing Logo-1.png";

function Navbar() {
  return (
    <header className="navbar">
      <a href="/" className="navbar-logo">
        <img src={tcsLogo} alt="The Clean Sector" />
      </a>

      <nav className="navbar-links">
        <a href="/">Home</a>
        <a href="#team">Team</a>
        <a href="#racing">Racing</a>
        <a href="#media">Media</a>
      </nav>

      <button className="driver-login">Driver Login</button>
    </header>
  );
}

export default Navbar;
