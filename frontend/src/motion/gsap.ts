import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

// Only core GSAP and ScrollTrigger are bundled. Registering twice is harmless.
gsap.registerPlugin(ScrollTrigger);

export { gsap, ScrollTrigger };
