"use client";

import { motion, useMotionTemplate, useMotionValueEvent, useScroll, useTransform } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { useRange } from "@/components/motion";
import { useIsDesktop } from "@/lib/hooks";

/** Length of the clip, used until the browser reports the real duration. */
const FALLBACK_DURATION = 12.3;
/** Scroll range (0–1) over which the whole clip plays, frame by frame. */
const SCRUB_FROM = 0.03;
const SCRUB_TO = 0.95;

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

export function Moments() {
  const sectionRef = useRef<HTMLElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const isDesktop = useIsDesktop();

  const { scrollYProgress } = useScroll({
    target: sectionRef,
    offset: ["start start", "end end"],
  });

  // The clip is a portrait (9:16). On phones it grows to full bleed; on desktop it grows to a
  // full-height portrait frame (a landscape crop would cut the hands off) over a soft backdrop.
  const [measuredSide, setEndSide] = useState(0); // vw
  const endSide = isDesktop ? measuredSide : 0;
  useEffect(() => {
    if (!isDesktop) return;
    const measure = () => {
      const frameW = (window.innerHeight * 9) / 16;
      setEndSide(frameW < window.innerWidth ? ((window.innerWidth - frameW) / 2 / window.innerWidth) * 100 : 0);
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [isDesktop]);

  const GROW = 0.28; // the arch finishes growing here, the clip keeps playing
  const startSide = isDesktop ? Math.max(33, endSide + 1) : 11; // vw
  const startTop = isDesktop ? 20 : 22; // % of height
  const endRadiusPx = isDesktop ? 28 : 0;

  const side = useRange(scrollYProgress, [0, GROW], [startSide, endSide]);
  const vert = useRange(scrollYProgress, [0, GROW], [startTop, 0]);
  const open = useRange<number>(scrollYProgress, [0, GROW], [1, 0]); // 1 = full arch, 0 = grown
  const radius = useTransform([side, open], ([s, k]: number[]) => (50 - s) * k);
  const radiusEnd = useTransform(open, (k: number) => endRadiusPx * (1 - k));
  const bottomRadius = useRange(scrollYProgress, [0, GROW], [28, endRadiusPx]);
  const clipPath = useMotionTemplate`inset(${vert}% ${side}vw ${vert}% ${side}vw round calc(${radius}vw + ${radiusEnd}px) calc(${radius}vw + ${radiusEnd}px) ${bottomRadius}px ${bottomRadius}px)`;

  const videoScale = useRange(scrollYProgress, [0, GROW], [1.2, 1]);
  const leftX = useRange(scrollYProgress, [0, 0.16], ["0vw", "-40vw"]);
  const rightX = useRange(scrollYProgress, [0, 0.16], ["0vw", "40vw"]);
  const sideOpacity = useRange(scrollYProgress, [0, 0.14], [1, 0]);
  const backdropOpacity = useRange(scrollYProgress, [0.04, GROW], [0, 1]);
  const captionOpacity = useRange(scrollYProgress, [0.78, 0.92], [0, 1]);
  const captionY = useRange(scrollYProgress, [0.78, 0.94], [40, 0]);
  const veil = useRange(scrollYProgress, [0.72, 0.92], [0, 1]);

  // ---- Scroll-scrubbed playback: scroll position ⇒ video time, every frame of the clip. ----
  const target = useRef(0);
  const current = useRef(0);
  const visible = useRef(false);

  const timeFor = (p: number) => {
    const d = videoRef.current?.duration;
    const duration = d && Number.isFinite(d) ? d : FALLBACK_DURATION;
    return clamp01((p - SCRUB_FROM) / (SCRUB_TO - SCRUB_FROM)) * duration;
  };
  useMotionValueEvent(scrollYProgress, "change", (p) => {
    target.current = timeFor(p);
  });

  useEffect(() => {
    const video = videoRef.current;
    const section = sectionRef.current;
    if (!video || !section) return;

    target.current = timeFor(scrollYProgress.get());
    current.current = target.current;

    let raf = 0;
    const tick = () => {
      // Ease towards the scroll target so flicks glide instead of jumping; one seek at a time.
      current.current += (target.current - current.current) * 0.2;
      if (Math.abs(target.current - current.current) < 0.004) current.current = target.current;
      if (video.readyState >= 2 && !video.seeking && Math.abs(video.currentTime - current.current) > 0.012) {
        video.currentTime = current.current;
      }
      raf = requestAnimationFrame(tick);
    };

    const observer = new IntersectionObserver(
      ([entry]) => {
        visible.current = entry.isIntersecting;
        cancelAnimationFrame(raf);
        if (entry.isIntersecting) {
          // iOS only decodes frames for seeking once playback has been allowed at least once.
          video.play().then(() => video.pause()).catch(() => {});
          raf = requestAnimationFrame(tick);
        }
      },
      { rootMargin: "30% 0px" },
    );
    observer.observe(section);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(raf);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <section
      ref={sectionRef}
      aria-labelledby="momentos-title"
      className="relative h-[460vh] bg-linen [contain:paint]"
    >
      <div className="sticky top-0 h-[100svh] overflow-hidden">
        {/* Soft backdrop behind the portrait frame (desktop) */}
        <motion.div
          aria-hidden="true"
          className="absolute inset-0 hidden bg-cover bg-center lg:block"
          style={{ opacity: backdropOpacity, backgroundImage: "url(/bordado-fundo.jpg)" }}
        >
          <div className="absolute inset-0 bg-ink/55" />
        </motion.div>

        {/* Video in an arch that grows */}
        <motion.div className="absolute inset-0 bg-blush" style={{ clipPath }}>
          {/* On desktop the video box is exactly the 9:16 frame, so nothing is cropped away */}
          <motion.div
            className="absolute inset-0 lg:left-[calc(50%-28.125vh)] lg:right-auto lg:w-[56.25vh]"
            style={{ scale: videoScale }}
          >
            <video
              ref={videoRef}
              className="size-full object-cover"
              muted
              playsInline
              preload="auto"
              disablePictureInPicture
              poster="/bordado-poster.jpg"
              aria-label="Mãos mostram uma cartela com presilhas ainda em desenho; na volta, as presilhas já estão bordadas com um bichinho, arco-íris e porquinhos"
            >
              {/* Phones get a smaller cut: fewer bytes and a lighter decode while scrubbing. */}
              <source src="/bordado-540.mp4" type="video/mp4" media="(max-width: 767px)" />
              <source src="/bordado.mp4" type="video/mp4" />
            </video>
          </motion.div>
          <motion.div
            className="absolute inset-0 bg-gradient-to-t from-ink/75 via-ink/15 to-transparent"
            style={{ opacity: veil }}
          />
        </motion.div>

        {/* Split headline that parts as the frame grows */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 flex flex-col items-center justify-between py-[9vh] lg:flex-row lg:justify-between lg:px-[4vw] lg:py-0"
        >
          <motion.p
            style={{ x: isDesktop ? leftX : 0, opacity: sideOpacity }}
            className="font-display text-[clamp(2.4rem,6vw,6rem)] font-[380] leading-none tracking-[-0.03em] text-cocoa"
          >
            Do desenho
          </motion.p>
          <motion.p
            style={{ x: isDesktop ? rightX : 0, opacity: sideOpacity }}
            className="font-display text-[clamp(2.4rem,6vw,6rem)] font-[340] italic leading-none tracking-[-0.03em] text-rose-deep"
          >
            ao bordado
          </motion.p>
        </div>

        {/* Caption once the clip reaches its end */}
        <motion.div
          style={{ opacity: captionOpacity, y: captionY }}
          className="absolute inset-x-0 bottom-0 px-5 pb-12 md:px-8 md:pb-16 lg:inset-y-0 lg:flex lg:items-center lg:px-[4vw] lg:pb-0"
        >
          <div className="mx-auto flex max-w-7xl flex-col gap-6 md:flex-row md:items-end md:justify-between lg:w-full lg:max-w-none lg:items-center">
            <div className="lg:max-w-[27vw]">
              <p className="font-script text-5xl leading-none text-blush md:text-6xl">Momentos Lulli</p>
              <h2
                id="momentos-title"
                className="font-display mt-3 max-w-2xl text-[clamp(2rem,4.4vw,4rem)] font-[380] leading-[1.02] tracking-[-0.02em] text-linen lg:text-[clamp(2rem,3vw,3.2rem)]"
              >
                Cada laço nasce de um <em className="text-blush">desenho</em> e ganha vida no bordado.
              </h2>
            </div>
            <p className="max-w-sm text-base leading-relaxed text-linen/85 md:text-lg lg:max-w-[22vw]">
              Do risco no papel ao último ponto: cada peça é bordada à mão, com paciência e
              carinho, para acompanhar cada fase da infância.
            </p>
          </div>
        </motion.div>
      </div>
    </section>
  );
}
