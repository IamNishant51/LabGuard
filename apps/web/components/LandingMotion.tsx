"use client";

import "lenis/dist/lenis.css";
import { useEffect } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";
import Lenis from "lenis";

/** Smooth scrolling (Lenis) and scroll-linked movement (GSAP) for the landing page.
 *  The page is complete without it, and none of it runs with reduced motion.
 *
 *  Markup hooks:
 *  data-drift="0.1"  moves against the scroll by that share of the window height
 *  data-words        the heading's words light up as it is read */
export default function LandingMotion() {
  useEffect(() => {
    gsap.registerPlugin(ScrollTrigger, SplitText);
    const mm = gsap.matchMedia();

    mm.add("(prefers-reduced-motion: no-preference)", () => {
      const lenis = new Lenis({ anchors: true });
      lenis.on("scroll", ScrollTrigger.update);
      const tick = (time: number) => lenis.raf(time * 1000);
      gsap.ticker.add(tick);
      gsap.ticker.lagSmoothing(0);

      // Leaving the first screen: the headline sinks behind the lab, and rows further away move less.
      const leave = { trigger: ".lp-hero", start: "top top", end: "bottom top", scrub: true };
      gsap.to(".lp-hero .lp-copy", { y: () => innerHeight * 0.34, ease: "none", scrollTrigger: leave });
      gsap.utils.toArray<HTMLElement>(".lp-row").forEach((row, i) => {
        gsap.to(row, { y: () => innerHeight * (0.12 - i * 0.06), ease: "none", scrollTrigger: leave });
      });

      gsap.utils.toArray<HTMLElement>("[data-drift]").forEach((el) => {
        const share = Number(el.dataset.drift);
        gsap.fromTo(
          el,
          { y: () => innerHeight * share },
          {
            y: () => innerHeight * -share,
            ease: "none",
            scrollTrigger: {
              trigger: el.closest("section"),
              start: "top bottom",
              end: "bottom top",
              scrub: true,
              invalidateOnRefresh: true,
            },
          }
        );
      });

      gsap.utils.toArray<HTMLElement>("[data-words]").forEach((el) => {
        const { words } = SplitText.create(el, { type: "words" });
        gsap.fromTo(
          words,
          { opacity: 0.16 },
          {
            opacity: 1,
            stagger: 0.5,
            ease: "none",
            scrollTrigger: { trigger: el, start: "top 88%", end: "top 48%", scrub: true },
          }
        );
      });

      gsap.fromTo(
        ".lp-monitor img",
        { scale: 0.8, rotate: -3 },
        {
          scale: 1,
          rotate: 0,
          ease: "none",
          scrollTrigger: { trigger: ".lp-alerts", start: "top bottom", end: "top top", scrub: true },
        }
      );
      gsap.fromTo(
        ".lp-desk",
        { scale: 1.16 },
        {
          scale: 1,
          ease: "none",
          scrollTrigger: { trigger: ".lp-setup", start: "top bottom", end: "bottom bottom", scrub: true },
        }
      );

      // The footer is uncovered from behind the page, then its name rises letter by letter.
      const uncover = { trigger: ".lp-footer", start: "top bottom", end: "bottom bottom", scrub: true };
      gsap.fromTo(".lp-footer-in", { y: () => innerHeight * -0.14 }, { y: 0, ease: "none", scrollTrigger: uncover });
      gsap.fromTo(
        ".lp-name span",
        { yPercent: 75 },
        { yPercent: 0, stagger: 0.12, ease: "power2.out", scrollTrigger: uncover }
      );

      // Opening a question changes the page height below it.
      const resized = new ResizeObserver(() => ScrollTrigger.refresh());
      resized.observe(document.querySelector(".lp-questions") as Element);

      return () => {
        resized.disconnect();
        gsap.ticker.remove(tick);
        lenis.destroy();
      };
    });

    return () => mm.revert();
  }, []);

  return null;
}
