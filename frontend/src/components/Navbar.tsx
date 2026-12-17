import "../styles/navbar.css";
function Navbar() {
  return (
    <header className="navbar">
      <a href="/" className="navbar-logo">
        TCS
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
