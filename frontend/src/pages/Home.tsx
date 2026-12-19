import "../styles/home.css";
import heroPorsche from "../assets/images/hero-porsche.png";
import About from "../components/About";
import UpcomingRace from "../components/UpcomingRace";
import Drivers from "../components/Drivers";
import Garage from "../components/Garage";
import RaceResults from "../components/RaceResults";
import { RaceCalendar } from "../components/RaceCalendar";
import { useRaceCalendar } from "../lib/raceCalendar";

function Home() {
  const calendar = useRaceCalendar(true);
  return (
    <main>
      <section className="hero">
        <img
          src={heroPorsche}
          alt="The Clean Sector Porsche 911 GT3 R"
          className="hero-image"
        />

        <div className="hero-overlay"></div>

        <div className="hero-content">
          <span className="hero-label">INDEPENDENT SIM RACING TEAM</span>

          <h1>THE CLEAN SECTOR</h1>

          <p>KEEP IT CLEAN.</p>
        </div>
      </section>

      <About />

      <UpcomingRace {...calendar} />

      <RaceCalendar {...calendar} />

      <Garage />

      <Drivers />

      <RaceResults />
    </main>
  );
}

export default Home;

