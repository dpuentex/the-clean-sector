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
  {
    name: "Diego Puente",
    role: "Driver",
    country: "Peru",
    flag: "🇵🇪",
    image: diegoPortrait,
  },
  {
    name: "Gerardo Mendoza",
    role: "Driver",
    country: "United States",
    flag: "🇺🇸",
    image: gerardoHelmet,
  },
  {
    name: "Alexander Kingston",
    role: "Driver",
    country: "United States",
    flag: "🇺🇸",
    image: alexHelmet,
  },
  {
    name: "Evan Hollingshead",
    role: "Driver",
    country: "United States",
    flag: "🇺🇸",
    image: evanHelmet,
  },
  {
    name: "Brandon Langslands",
    role: "Driver",
    country: "United States",
    flag: "🇺🇸",
    image: brandonHelmet,
  },
];

const crew: TeamMember[] = [
  {
    name: "Robert Meriales",
    role: "Crew Chief",
    image: crewHeadset,
  },
  {
  name: "Sebastian Zeno",
  role: "Crew Chief",
  image: sebastianPortrait,
  },
];

function TeamCard({ member }: { member: TeamMember }) {
  return (
    <article className="driver-card">
      <div className="driver-portrait">
        <img
          src={member.image}
          alt={`${member.name} — ${member.role}`}
          loading="lazy"
        />
      </div>

      <div className="driver-info">
        <div className="driver-meta">
          <h3>{member.name}</h3>

          <p className="driver-role">{member.role}</p>
        </div>

        {member.flag && (
          <span className="driver-flag" title={member.country}>
            {member.flag}
          </span>
        )}
      </div>
    </article>
  );
}

function Drivers() {
  return (
    <section className="drivers" id="team">
      <div className="drivers-header">
        <h2>MEET THE DRIVERS.</h2>

        <p>United by a passion for motorsport and competitive racing.</p>
      </div>

      <div className="drivers-grid">
        {drivers.map((driver) => (
          <TeamCard key={driver.name} member={driver} />
        ))}
      </div>

      <div className="crew-section">
        <div className="drivers-header">
          <h2>THE PIT WALL.</h2>

          <p>The team behind the drivers.</p>
        </div>

        <div className="drivers-grid">
          {crew.map((member) => (
            <TeamCard key={member.name} member={member} />
          ))}
        </div>
      </div>
    </section>
  );
}

export default Drivers;
