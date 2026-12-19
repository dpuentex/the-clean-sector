import { Link } from "react-router";
import "../styles/navbar.css";
import tcsLogo from "../assets/logos/The Clean Sector Racing Logo-1.png";

function Navbar() {
  return (
    <header className="navbar">
      <Link to="/" className="navbar-logo">
        <img src={tcsLogo} alt="The Clean Sector" />
      </Link>

      <nav className="navbar-links">
        <Link to="/">Home</Link>
        <a href="#team">Team</a>
        <a href="/#calendar">Racing</a>
        <a href="/#garage">Garage</a>
        <a href="#media">Media</a>
      </nav>

      <Link to="/login" className="driver-login">
        Driver Login
      </Link>
    </header>
  );
}

export default Navbar;

