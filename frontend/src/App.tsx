import { BrowserRouter, Routes, Route } from "react-router";

import Navbar from "./components/Navbar";
import Home from "./pages/Home";
import Footer from "./components/Footer";
import Login from "./pages/Login";
import Dashboard from "./pages/Dashboard";
import AccountSetup from "./pages/AccountSetup";
import SiteMotion from "./components/SiteMotion";
import "./styles/mobile-optimization.css";

function App() {
  return (
    <BrowserRouter>
      <SiteMotion />
      <Routes>
        <Route
          path="/"
          element={
            <>
              <Navbar />
              <Home />
              <Footer />
            </>
          }
        />

        <Route path="/login" element={<Login />} />
        <Route path="/account" element={<AccountSetup />} />
        <Route path="/dashboard" element={<Dashboard />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
