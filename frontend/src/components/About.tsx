import "../styles/about.css";

function About() {
  return (
    <section className="about" id="about">
      <div className="about-label">
        <span className="about-line"></span>
        01 / WHO WE ARE
      </div>

      <div className="about-content">
        <div className="about-heading">
          <h2>
            BUILT ON
            <br />
            PRECISION.
            <span>
              DRIVEN BY
              <br />
              COMPETITION.
            </span>
          </h2>
        </div>

        <div className="about-description">
          <p>
            The Clean Sector is an independent sim racing team united by a
            passion for motorsport, competitive racing, and continuous
            improvement.
          </p>

          <p>
            From sprint races to endurance events, we believe that success comes
            from consistency, discipline, and teamwork.
          </p>

          <p className="about-motto">KEEP IT CLEAN.</p>
        </div>
      </div>

      <div className="about-stats">
        <div className="about-stat">
          <h3>05</h3>
          <span>TEAM DRIVERS</span>
        </div>

        <div className="about-stat">
          <h3>P6</h3>
          <span>LAST RACE RESULT - SPA 12 HOURS</span>
        </div>

        <div className="about-stat">
          <h3>24H</h3>
          <span>NEXT CHALLENGE — DAYTONA</span>
        </div>
      </div>
    </section>
  );
}

export default About;
