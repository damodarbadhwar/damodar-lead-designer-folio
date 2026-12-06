/**
 * Content for the AI experiments page (/ai-mode/acid), read from folders:
 *
 *   public/experiments/bento/        → the poster wall (bento)
 *   public/experiments/workflow-1/   → mini case study 01
 *   public/experiments/workflow-2/   → mini case study 02
 *
 * Drop files in and they show up, sorted by filename (so prefix 01-, 02-…
 * to set the order). Images: png, jpg, webp, gif, avif. Video: mp4, webm.
 * The name shown is the filename without extension, numbers prefix or "@2x"
 * (e.g. "02-The pivot@2x.png" → "The pivot").
 *
 * A case study's title and one-line description live in WORKFLOW_TEXT below.
 * Give it an `embed` URL to show that live page in the frame instead of pictures.
 * While a workflow folder is empty, its case study falls back to FALLBACK
 * (the existing Breakpoint studio frames / the placeholder cards).
 *
 * Folders are read every time a page renders, so new files appear on refresh.
 */
import fs from "node:fs";
import path from "node:path";

export type Slide = {
  src?: string;
  frame?: [number, number];
  alt?: string;
  label: string;
  line: string;
};

export type Workflow = {
  id: string;
  name: string;
  pitch: string;
  tags: string[];
  slides: Slide[];
  /** A live page shown in the frame instead of pictures */
  embed?: string;
  /** Frames are built in code (see AnalystStrip) instead of read from the folder */
  coded?: boolean;
};

export type BentoItem = {
  kind: "motion" | "poster";
  title: string;
  size: "s" | "wide" | "tall" | "big";
  src?: string;
  alt?: string;
  /** Makes the title a link (opens in a new tab) in the full-screen view */
  href?: string;
};

// ── Folder reading ───────────────────────────────────────────────
const PUBLIC = path.join(process.cwd(), "public");
const IMAGE = /\.(png|jpe?g|webp|gif|avif)$/i;
const VIDEO = /\.(mp4|webm)$/i;
const MOTION = /\.(gif|mp4|webm)$/i;

function listMedia(dir: string): string[] {
  try {
    return fs
      .readdirSync(path.join(PUBLIC, dir))
      .filter((f) => !f.startsWith(".") && (IMAGE.test(f) || VIDEO.test(f)))
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" }));
  } catch {
    return [];
  }
}
// Filenames can have spaces and "@", so each part is URL-encoded
const fileUrl = (dir: string, file: string) =>
  "/" + [...dir.split("/"), file].map((p) => encodeURIComponent(p).replace(/%40/g, "@")).join("/");
const niceName = (file: string) =>
  file
    .replace(/\.[^.]+$/, "")
    .replace(/@\d+(\.\d+)?x$/i, "")
    .replace(/^\d+[\s._-]*/, "")
    .replace(/[_-]+/g, " ")
    .trim() || file;

// ── Bento (public/experiments/bento) ─────────────────────────────
// Captions that differ from the filename (and links), by filename
const BENTO_META: Record<string, { title?: string; href?: string }> = {
  "Elevating emotions.gif": { title: "Celebrating limit increase" },
  "Scan and Pay_2.mp4": { title: "Success screen in Indian theme" },
  "shield-animation.gif": { title: "Security badge for Boxx Insurance", href: "https://boxxinsurance.com/us/en/" },
  "dosa dose branding.png": { title: "Dosa dose branding", href: "https://maps.app.goo.gl/5LjFtCm8q51Jb8EdA" },
};

export function getBento(): BentoItem[] {
  const dir = "experiments/bento";
  return listMedia(dir).map((f) => {
    const kind = MOTION.test(f) ? "motion" : "poster";
    const meta = BENTO_META[f];
    const title = meta?.title ?? niceName(f);
    return { kind, title, size: kind === "motion" ? "wide" : "tall", src: fileUrl(dir, f), alt: title, href: meta?.href };
  });
}

// ── Mini case studies (public/experiments/workflow-1, workflow-2) ─
const WORKFLOW_TEXT: { folder: string; id: string; name: string; pitch: string; tags: string[]; embed?: string; coded?: boolean }[] = [
  {
    folder: "experiments/workflow-1",
    id: "workflow-1",
    name: "Claude as my running coach",
    pitch: "",
    tags: ["Figma plugin", "1 day, not 3", "0 credits"],
  },
  {
    folder: "experiments/workflow-2",
    id: "workflow-2",
    name: "Claude as my research analyst",
    pitch: "",
    tags: [],
    coded: true,
  },
];

// Used only while a workflow folder is empty
const FALLBACK: Slide[][] = [
  [
    { src: "/breakpoint-studio/Breakpoint-Studio-1.png", frame: [422, 844], label: "Background", line: "7 breakpoints per mobile screen, all by hand.", alt: "Background: designers hand off 7 breakpoints per mobile screen, done by hand until early 2026" },
    { src: "/breakpoint-studio/Breakpoint-Studio-2.png", frame: [422, 844], label: "The pivot", line: "From a Figma skill to a plugin that burns no credits.", alt: "The pivot: turning a Figma skill into a Figma plugin that does the same job without burning credits" },
    { src: "/breakpoint-studio/Breakpoint-Studio-3.png", frame: [600, 844], label: "How it works", line: "Pick a native screen, capture references, generate.", alt: "How it works: the Breakpoint studio plugin panel with native screen and desktop references" },
    { src: "/breakpoint-studio/Breakpoint-Studio-4.png", frame: [422, 844], label: "Impact", line: "Hand-off ready in 1 day instead of 3.", alt: "Impact: hand-off ready in 1 day instead of 3, with 0 credits" },
    { src: "/breakpoint-studio/Breakpoint-Studio-5.png", frame: [422, 844], label: "Future", line: "Scaling across teams, demoed to three pods.", alt: "Future: scaling across teams, demoed to three pods" },
    { src: "/breakpoint-studio/Breakpoint-Studio-6.png", frame: [422, 844], label: "Limitations", line: "New layouts need fresh references.", alt: "Limitations: new layouts need fresh references, and designs need about 10% manual tweaking" },
  ],
  [
    { label: "Background", line: "What was slow, manual or expensive." },
    { label: "The pivot", line: "The moment AI changed the job." },
    { label: "How it works", line: "The tool, the prompt, the loop." },
    { label: "Impact", line: "The number that moved." },
    { label: "Future", line: "Where it goes next." },
    { label: "Limitations", line: "What it still can't do." },
  ],
];

export function getWorkflows(): Workflow[] {
  return WORKFLOW_TEXT.map((w, i) => {
    if (w.coded) {
      const labels = ["Intro", "Report structure", "Example"];
      return { id: w.id, name: w.name, pitch: w.pitch, tags: w.tags, coded: true, slides: labels.map((label) => ({ label, line: "", alt: `${w.name}: ${label}` })) };
    }
    const files = listMedia(w.folder);
    const slides: Slide[] = files.length
      ? files.map((f) => {
          const label = niceName(f);
          return { src: fileUrl(w.folder, f), label, line: "", alt: `${w.name}: ${label}` };
        })
      : FALLBACK[i];
    return { id: w.id, name: w.name, pitch: w.pitch, tags: w.tags, slides, embed: w.embed };
  });
}
