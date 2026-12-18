import "../styles/upcoming-race.css";
import daytonaPorsche from "../assets/images/daytona-porsche.png";

function UpcomingRace() {
  return (
    <section className="upcoming-race" id="racing">
      <img
        src={daytonaPorsche}
        alt="The Clean Sector Porsche 911 GT3 R at Daytona"
        className="race-image"
      />

      <div className="race-overlay"></div>

      <div className="race-content">
        <p className="race-label">NEXT RACE — JANUARY 2027</p>

        <h2>
          24 HOURS OF
          <br />
          DAYTONA.
        </h2>

        <p className="race-description">
          After finishing P6 in our endurance debut at Spa, The Clean Sector
          takes on its next challenge at Daytona International Speedway.
        </p>

        <div className="race-details">
          <div>
            <span>MACHINE</span>
            <h3>Porsche 911 GT3 R (992)</h3>
          </div>

          <div>
            <span>LINEUP</span>
            <h3>5 Drivers</h3>
          </div>

          <div>
            <span>DURATION</span>
            <h3>24 Hours</h3>
          </div>
        </div>

        <p className="race-status">
          <span className="status-dot"></span>
          TEAM PREPARATIONS UNDERWAY
        </p>
      </div>
    </section>
  );
}

export default UpcomingRace;
