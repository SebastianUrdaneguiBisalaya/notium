import { useEffect } from "react";
import type { ReactNode } from "react";

/** Smooth scrolling and entrance animations, skipped for reduced motion. */
export function SmoothScroll({ children }: { children: ReactNode }) {
  useEffect(() => {
    // A visit starts at the top unless the address points at a section.
    window.history.scrollRestoration = "manual";
    if (!window.location.hash) window.scrollTo(0, 0);

    let active = true;
    let clean: (() => void) | undefined;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");

    async function setup(): Promise<void> {
      const [{ gsap }, { ScrollTrigger }, { ScrollSmoother }] = await Promise.all([
        import("gsap"),
        import("gsap/ScrollTrigger"),
        import("gsap/ScrollSmoother"),
      ]);
      if (!active || reduced.matches) return;
      gsap.registerPlugin(ScrollTrigger, ScrollSmoother);
      ScrollTrigger.clearScrollMemory("manual");
      const context = gsap.context(() => {
        const smoother = ScrollSmoother.create({
          wrapper: "#smooth-wrapper",
          content: "#smooth-content",
          smooth: 0.5,
        });
        gsap.set("[data-reveal]", { y: 22, opacity: 0 });
        ScrollTrigger.batch("[data-reveal]", {
          start: "top bottom-=40",
          once: true,
          onEnter: (elements) =>
            void gsap.to(elements, {
              y: 0,
              opacity: 1,
              duration: 0.7,
              ease: "power2.out",
              stagger: 0.08,
              clearProps: "all",
            }),
        });

        function onClick(event: MouseEvent): void {
          if (!(event.target instanceof Element)) return;
          // Links inside the app mockup are part of the note, not of the page.
          if (event.target.closest("[data-mockup]")) return;
          const hash = event.target.closest('a[href^="#"]')?.getAttribute("href");
          const target = hash && document.getElementById(hash.slice(1));
          if (!target) return;
          event.preventDefault();
          window.history.pushState(null, "", hash);
          smoother.scrollTo(target, true, "top 64px");
        }
        document.addEventListener("click", onClick);
        return () => document.removeEventListener("click", onClick);
      });
      clean = () => context.revert();
    }

    void setup();
    return () => {
      active = false;
      clean?.();
    };
  }, []);

  return (
    <div id="smooth-wrapper">
      <div id="smooth-content">{children}</div>
    </div>
  );
}
