import { useState } from "react";
import "../styles/drivers.css";

import diegoPortrait from "../assets/drivers/diego-puente.png";
import gerardoHelmet from "../assets/drivers/gerardo-mendoza.png";
import alexHelmet from "../assets/drivers/alexander-kingston.png";
import evanHelmet from "../assets/drivers/evan-hollingshead.png";
import brandonHelmet from "../assets/drivers/brandon.png";
import sebastianPortrait from "../assets/drivers/sebastian-zeno.png";
import crewHeadset from "../assets/drivers/crew-chief-headset.png";

type TeamMember = {
  name: string;
  role: string;
  image: string;
  country?: string;
  flag?: string;
};

const drivers: TeamMember[] = [
  { name: "Diego Puente", role: "Driver", country: "Peru", flag: "🇵🇪", image: diegoPortrait },
  { name: "Gerardo Mendoza", role: "Driver", country: "United States", flag: "🇺🇸", image: gerardoHelmet },
  { name: "Alexander Kingston", role: "Driver", country: "United States", flag: "🇺🇸", image: alexHelmet },
  { name: "Evan Hollingshead", role: "Driver", country: "United States", flag: "🇺🇸", image: evanHelmet },
  { name: "Brandon Langslands", role: "Driver", country: "United States", flag: "🇺🇸", image: brandonHelmet },
];

const crew: TeamMember[] = [
  { name: "Robert Meriales", role: "Crew Chief", image: crewHeadset },
  { name: "Sebastian Zeno", role: "Crew Chief", image: sebastianPortrait },
];

function Country({ member }: { member: TeamMember }) {
  if (!member.country) return null;
  return <span className="tcs-team-country"><span aria-hidden="true">{member.flag}</span>{member.country}</span>;
}

function CrewCard({ member }: { member: TeamMember }) {
  return (
    <article className="driver-card tcs-crew-card">
      <div className="tcs-crew-photo">
        <img src={member.image} alt={member.name + " profile artwork"} loading="lazy" decoding="async" />
      </div>
      <div className="tcs-crew-person">
        <p>{member.role}</p>
        <h3>{member.name}</h3>
        <Country member={member} />
      </div>
    </article>
  );
}

export default function Drivers() {
  const [selected, setSelected] = useState(0);
  const member = drivers[selected] ?? drivers[0];
  if (!member) return null;
  function step(direction: number) {
    setSelected(current => (current + direction + drivers.length) % drivers.length);
  }

  return (
    <section className="drivers" id="team" aria-labelledby="tcs-drivers-title">
      <header className="drivers-header">
        <h2 id="tcs-drivers-title">MEET THE DRIVERS.</h2>
      </header>
      <div className="tcs-team-showcase">
        <div className="tcs-team-stage" id="tcs-selected-driver">
          <div className="tcs-team-portrait" key={member.name}>
            <img src={member.image} alt={member.name + " profile artwork"} loading="lazy" decoding="async" />
          </div>
          <div className="tcs-team-details">
            <div aria-live="polite" aria-atomic="true"><div className="tcs-team-profile" key={member.name}>
              <span className="tcs-team-role">{member.role}</span>
              <h3>{member.name}</h3>
              <Country member={member}/>
              <div className="tcs-team-stripes" aria-hidden="true"><i/><i/><i/></div>
            </div></div>
            <div className="tcs-team-controls">
              <button type="button" onClick={()=>step(-1)} aria-label="Previous driver">←</button>
              <span>{String(selected+1).padStart(2,"0")} / {String(drivers.length).padStart(2,"0")}</span>
              <button type="button" onClick={()=>step(1)} aria-label="Next driver">→</button>
            </div>
          </div>
        </div>
        <div className="tcs-team-roster" aria-label="Select a driver">
          {drivers.map((driver, index) => (
            <button className="tcs-team-select" type="button" key={driver.name} aria-pressed={index===selected}
              aria-controls="tcs-selected-driver" onClick={()=>setSelected(index)}>
              <span className="tcs-team-thumb">
                <img src={driver.image} alt="" loading="lazy" decoding="async" />
              </span>
              <span className="tcs-team-select-copy">
                <strong>{driver.name}</strong>
                <Country member={driver}/>
              </span>
              <span className="tcs-team-indicator" aria-hidden="true">↗</span>
            </button>
          ))}
        </div>
      </div>

      <section className="crew-section" aria-labelledby="tcs-crew-title">
        <header className="drivers-header">
          <h2 id="tcs-crew-title">THE PIT WALL.</h2>
        </header>
        <div className="tcs-crew-grid">
          {crew.map(member=><CrewCard key={member.name} member={member}/>)}
        </div>
      </section>
    </section>
  );
}
