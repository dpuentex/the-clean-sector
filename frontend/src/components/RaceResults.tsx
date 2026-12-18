import "../styles/race-results.css";
import spaPorsche from "../assets/images/spa-porsche-cup-black.png";

const results = [
  {
    id: "spa-12h-2026",
    event: "12 Hours of Spa",
    circuit: "Circuit de Spa-Francorchamps",
    date: "November 2026",
    car: "Porsche 911 GT3 Cup (992.2)",
    start: "Pit Lane",
    finish: "P6",
    duration: "12 Hours",
    drivers: 4,
    status: "Finished",
    image: spaPorsche,
    description: "From the pit lane to P6 in our endurance racing debut.",
  },
];

function RaceResults() {
  return (
    <section className="race-results" id="results">
      <div className="results-header">
        <h2>RACE RESULTS.</h2>
        <p>Our journey through competitive sim racing.</p>
      </div>

      <div className="results-list">
        {results.map((result) => (
          <article className="result-card" key={result.id}>
            <div className="result-image-container">
              <img
                src={result.image}
                alt={`The Clean Sector Porsche at ${result.event}`}
                className="result-image"
                loading="lazy"
              />
              <div className="result-image-overlay"></div>
            </div>

            <div className="result-content">
              <div className="result-top">
                <span className="result-date">{result.date}</span>

                <span className="result-status">
                  <span className="result-status-dot"></span>
                  {result.status}
                </span>
              </div>

              <div className="result-main">
                <div className="result-information">
                  <h3>{result.event}</h3>
                  <p>{result.circuit}</p>
                  <p>{result.car}</p>
                </div>

                <div className="result-position">
                  <strong>{result.finish}</strong>
                  <span>FINISH</span>
                </div>
              </div>

              <div className="result-details">
                <div>
                  <span>START</span>
                  <h4>{result.start}</h4>
                </div>

                <div>
                  <span>DURATION</span>
                  <h4>{result.duration}</h4>
                </div>

                <div>
                  <span>DRIVERS</span>
                  <h4>{result.drivers}</h4>
                </div>
              </div>

              <p className="result-description">{result.description}</p>

              <p className="result-image-caption">Illustrative race artwork</p>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

export default RaceResults;
