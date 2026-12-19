import { useEffect, useRef, useState } from "react";
import "../styles/garage.css";

import cupFront from "../assets/garage/studio/cup-front-three-quarter.webp";
import cupSide from "../assets/garage/studio/cup-side.webp";
import cupRear from "../assets/garage/studio/cup-rear-three-quarter.webp";
import cupOverhead from "../assets/garage/studio/cup-front-overhead.webp";
import originalFront from "../assets/garage/studio/original-front-three-quarter.webp";
import originalSide from "../assets/garage/studio/original-side.webp";
import originalRear from "../assets/garage/studio/original-rear-three-quarter.webp";
import originalOverhead from "../assets/garage/studio/original-front-overhead.webp";
import incaFront from "../assets/garage/studio/inca-front-three-quarter.webp";
import incaSide from "../assets/garage/studio/inca-side.webp";
import incaRear from "../assets/garage/studio/inca-rear-three-quarter.webp";
import incaOverhead from "../assets/garage/studio/inca-front-overhead.webp";

import spectrumFront from "../assets/garage/studio/spectrum-front-three-quarter.webp";
import spectrumSide from "../assets/garage/studio/spectrum-side.webp";
import spectrumRear from "../assets/garage/studio/spectrum-rear-three-quarter.webp";
import spectrumOverhead from "../assets/garage/studio/spectrum-front-overhead.webp";

type Photo = { src: string; label: string };
type Car = { name: string; livery: string; description: string; photos: Photo[] };
const cars: Car[] = [
  {
    name: "Porsche 911 GT3 Cup (992.2)",
    livery: "CUP",
    description: "Our endurance debut at the 12 Hours of Spa. From the pit lane to P6.",
    photos: [
      { src: cupFront, label: "Front three-quarter" },
      { src: cupSide, label: "Side profile" },
      { src: cupOverhead, label: "Elevated front view" },
      { src: cupRear, label: "Rear three-quarter" },
    ],
  },
  {
    name: "Porsche 911 GT3 R (992)",
    livery: "ORIGINAL",
    description: "Our original black-and-white GT3 livery with signature purple, green and yellow accents.",
    photos: [
      { src: originalFront, label: "Front three-quarter" },
      { src: originalSide, label: "Side profile" },
      { src: originalOverhead, label: "Elevated front view" },
      { src: originalRear, label: "Rear three-quarter" },
    ],
  },
  {
    name: "Porsche 911 GT3 R (992)",
    livery: "INCA EDITION",
    description: "Pearl white with a central Peruvian-inspired textile pattern.",
    photos: [
      { src: incaFront, label: "Front three-quarter" },
      { src: incaSide, label: "Side profile" },
      { src: incaOverhead, label: "Elevated front view" },
      { src: incaRear, label: "Rear three-quarter" },
    ],
  },
  {
    name: "Porsche 911 GT3 R (992)",
    livery: "SPECTRUM",
    description: "A black base with a green, blue and purple geometric gradient.",
    photos: [
      { src: spectrumFront, label: "Front three-quarter" },
      { src: spectrumSide, label: "Side profile" },
      { src: spectrumOverhead, label: "Elevated front view" },
      { src: spectrumRear, label: "Rear three-quarter" },
    ],
  },
];

const frames = cars.flatMap((car, carIndex) =>
  car.photos.map((photo, photoIndex) => ({ carIndex, photoIndex, car, photo }))
);
const LAST_FRAME = frames.length - 1;
const SCROLL_UNITS = LAST_FRAME + 0.65;
const HOLD = 0.28;
const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

function scrollPosition(units: number) {
  const frame = Math.floor(units);
  const t = clamp((units - frame - HOLD) / (1 - HOLD), 0, 1);
  return Math.min(LAST_FRAME, frame + t * t * (3 - 2 * t));
}

type Selection = { car: number; photo: number };

function Garage() {
  const [activeIndex, setActiveIndex] = useState(0);
  const runwayRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const progressRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const activeRef = useRef(0);
  const frame = frames[activeIndex];
  const nextCar = cars[frame.carIndex + 1];

  const [selection, setSelection] = useState<Selection | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const open = selection !== null;
  const car = selection ? cars[selection.car] : null;
  const photo = car && selection ? car.photos[selection.photo] : null;

  useEffect(() => {
    const runway = runwayRef.current;
    const stage = stageRef.current;
    const track = trackRef.current;
    if (!runway || !stage || !track) return;

    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const navbar = document.querySelector<HTMLElement>(".navbar");
    let request = 0;
    let top = 0;

    function measure() {
      const position = navbar ? getComputedStyle(navbar).position : "";
      top = navbar && (position === "fixed" || position === "sticky")
        ? Math.max(0, navbar.offsetHeight + (parseFloat(getComputedStyle(navbar).top) || 0))
        : 0;
      runway!.style.setProperty("--garage-top", `${top}px`);
    }

    function update() {
      request = 0;
      const range = Math.max(1, runway!.offsetHeight - stage!.offsetHeight);
      const progress = clamp((top - runway!.getBoundingClientRect().top) / range, 0, 1);
      const units = progress * SCROLL_UNITS;
      const position = motion.matches
        ? Math.min(LAST_FRAME, Math.floor(units))
        : scrollPosition(units);
      const index = Math.round(position);
      track!.style.transform = `translate3d(${-position * 100}%, 0, 0)`;
      if (progressRef.current) progressRef.current.style.transform = `scaleX(${position / LAST_FRAME})`;
      if (index !== activeRef.current) {
        activeRef.current = index;
        setActiveIndex(index);
      }
    }

    function schedule() {
      if (!request) request = requestAnimationFrame(update);
    }
    function resize() {
      measure();
      schedule();
    }

    measure();
    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", resize);
    motion.addEventListener("change", schedule);
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
    if (navbar) observer?.observe(navbar);
    observer?.observe(stage);
    return () => {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", resize);
      motion.removeEventListener("change", schedule);
      observer?.disconnect();
      cancelAnimationFrame(request);
    };
  }, []);

  function jumpTo(index: number) {
    const runway = runwayRef.current;
    const stage = stageRef.current;
    if (!runway || !stage) return;
    const target = clamp(index, 0, LAST_FRAME);
    const range = Math.max(1, runway.offsetHeight - stage.offsetHeight);
    const top = parseFloat(getComputedStyle(stage).top) || 0;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({
      top: window.scrollY + runway.getBoundingClientRect().top - top
        + range * (target + HOLD / 2) / SCROLL_UNITS,
      behavior: reduced ? "instant" : "smooth",
    });
  }

  function skipGallery() {
    endRef.current?.focus({ preventScroll: true });
    endRef.current?.scrollIntoView({
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
      block: "start",
    });
  }

  useEffect(() => {
    if (!open) return;
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
      if (dialog.open) dialog.close();
    };
  }, [open]);

  function movePhoto(direction: number) {
    setSelection((current) => {
      if (!current) return null;
      const count = cars[current.car].photos.length;
      return { ...current, photo: (current.photo + direction + count) % count };
    });
  }

  function closeGallery() {
    setSelection(null);
    triggerRef.current?.focus();
  }

  return (
    <section id="garage" className="tcs-garage" aria-labelledby="garage-heading">
      <div className="tcs-garage-runway" ref={runwayRef}>
        <div className="tcs-garage-pinned" ref={stageRef}>
          <header className="tcs-garage-header">
            <div className="tcs-garage-heading-group">
              <h2 id="garage-heading">THE GARAGE.</h2>
              <span>SCROLL TO EXPLORE <span aria-hidden="true">↓</span></span>
            </div>
            <button className="tcs-garage-skip" type="button" onClick={skipGallery}>SKIP GALLERY <span aria-hidden="true">↓</span></button>
          </header>

          <div className="tcs-garage-showcase">
            <div className="tcs-garage-track" ref={trackRef} aria-hidden="true">
              {frames.map((item, index) => (
                <div className="tcs-garage-slide" key={item.photo.src}>
                  <img src={item.photo.src} alt="" width={1672} height={941}
                    loading={Math.abs(index - activeIndex) <= 1 ? "eager" : "lazy"} decoding="async" />
                </div>
              ))}
            </div>
            <button type="button" className="tcs-garage-expand"
              aria-label={`Expand ${frame.car.name} — ${frame.car.livery} — ${frame.photo.label}`}
              onClick={(event) => {
                triggerRef.current = event.currentTarget;
                setSelection({ car: frame.carIndex, photo: frame.photoIndex });
              }}>EXPAND <span aria-hidden="true">↗</span></button>
          </div>

          <div className="tcs-garage-console">
            <div className="tcs-garage-details">
              <div className="tcs-garage-livery">{frame.car.livery}</div>
              <h3>{frame.car.name}</h3>
              <p>{frame.car.description}</p>
            </div>
            <div className="tcs-garage-controls">
              <div className="tcs-garage-angle-row">
                <button type="button" className="tcs-garage-arrow" aria-label="Previous view"
                  disabled={activeIndex === 0} onClick={() => jumpTo(activeIndex - 1)}>←</button>
                <div className="tcs-garage-angle-text">
                  <span>{frame.photo.label}</span>
                  <span>{String(frame.photoIndex + 1).padStart(2, "0")} / 04</span>
                </div>
                <button type="button" className="tcs-garage-arrow" aria-label="Next view"
                  disabled={activeIndex === LAST_FRAME} onClick={() => jumpTo(activeIndex + 1)}>→</button>
              </div>
              <div className="tcs-garage-angle-selector" aria-label="Select angle">
                {frame.car.photos.map((photo, index) => (
                  <button type="button" key={photo.src}
                    aria-label={photo.label} aria-pressed={index === frame.photoIndex}
                    onClick={() => jumpTo(frame.carIndex * frame.car.photos.length + index)}>
                    <span>{["FRONT", "SIDE", "TOP", "REAR"][index]}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="tcs-garage-footer">
            <nav className="tcs-garage-liveries" aria-label="Choose a livery">
              {cars.map((item, index) => (
                <button key={item.livery} type="button" aria-pressed={index === frame.carIndex}
                  onClick={() => jumpTo(cars.slice(0, index).reduce((sum, entry) => sum + entry.photos.length, 0))}>
                  {item.livery}
                </button>
              ))}
            </nav>
            <span className="tcs-garage-next">
              {frame.photoIndex === frame.car.photos.length - 1
                ? nextCar
                  ? <>COMING UP <strong>{nextCar.livery} →</strong></>
                  : <>END OF GALLERY <strong>CONTINUE ↓</strong></>
                : <>SCROLL <strong>↓</strong></>}
            </span>
          </div>
          <div className="tcs-garage-progress" aria-hidden="true"><div ref={progressRef} /></div>
        </div>
      </div>
      <div className="tcs-garage-end" ref={endRef} tabIndex={-1}>
        <p className="tcs-garage-artwork-note">AI-assisted studio renders of our iRacing liveries.</p>
      </div>
      <dialog ref={dialogRef} className="tcs-garage-dialog" aria-labelledby="garage-dialog-title"
        onClose={closeGallery}
        onClick={(event) => { if (event.target === event.currentTarget) dialogRef.current?.close(); }}
        onKeyDown={(event) => {
          if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
            event.preventDefault();
            movePhoto(event.key === "ArrowLeft" ? -1 : 1);
          }
        }}>
        {car && selection && photo && (
          <div className="tcs-garage-dialog-body">
            <header className="tcs-garage-dialog-header">
              <div><span className="tcs-garage-livery">{car.livery}</span><h3 id="garage-dialog-title">{car.name}</h3></div>
              <button className="tcs-garage-close" type="button" aria-label="Close gallery" onClick={() => dialogRef.current?.close()}>CLOSE <span aria-hidden="true">×</span></button>
            </header>
            <div className="tcs-garage-stage">
              <img src={photo.src} alt={`${car.name}, ${car.livery}, ${photo.label}`} />
            </div>
            <div className="tcs-garage-gallery-nav">
              <button type="button" onClick={() => movePhoto(-1)} aria-label="Previous image">← PREV</button>
              <div aria-live="polite"><strong>{photo.label}</strong><span>{selection.photo + 1} / {car.photos.length}</span></div>
              <button type="button" onClick={() => movePhoto(1)} aria-label="Next image">NEXT →</button>
            </div>
            <div className="tcs-garage-thumbs" aria-label="Select a view">
              {car.photos.map((item, index) => (
                <button type="button" key={item.src} aria-label={item.label}
                  aria-pressed={selection.photo === index}
                  onClick={() => setSelection({ car: selection.car, photo: index })}>
                  <img src={item.src} alt="" />
                </button>
              ))}
            </div>
          </div>
        )}
      </dialog>
    </section>
  );
}

export default Garage;
