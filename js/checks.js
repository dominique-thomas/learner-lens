/*
  Project: Learner Lens
  Description: Measures each page and turns the results into effort levels and notes
  Author: Dominique Thomas (github.com/dominique-thomas)
  Usage: Publicly accessible for demonstration and educational reference. Viewing is permitted; reuse, modification, or redistribution requires prior written permission.
*/

import { getFileSize } from "./reader.js";

//----------------------------------
//  Settings
//----------------------------------

// File size limits for page weight notes
const weightLimits = {
  imageKB: 500,
  gifKB: 1024,
  videoMB: 50,
  audioMBPerMinute: 1,
  pageMB: 5,
  packageMB: 100
};

// Caption limits: characters per line, lines per caption, and reading speed in characters per second
const captionLimits = { lineLength: 42, lines: 2, charsPerSecond: 20 };

// Thresholds by learner experience: words of text, minutes of media, and pages in a row without an activity
const thresholds = {
  beginner: { textMedium: 50, textHigh: 120, mediaMedium: 2, mediaHigh: 4, run: 3 },
  intermediate: { textMedium: 80, textHigh: 180, mediaMedium: 3, mediaHigh: 6, run: 4 },
  advanced: { textMedium: 120, textHigh: 260, mediaMedium: 5, mediaHigh: 10, run: 6 }
};

//----------------------------------
//  Page Visibility
//----------------------------------

// Briefly unhide a page and anything above it that hides it, keeping its own layout, and return a function that puts it back
function revealPage(elements) {
  const changed = [];

  elements.forEach((el) => {
    for (let node = el; node && node.tagName !== "BODY"; node = node.parentElement) {
      const win = node.ownerDocument.defaultView;
      if (node.hidden || win.getComputedStyle(node).display === "none") {
        changed.push({ node, hidden: node.hidden, style: node.getAttribute("style") });
        node.hidden = false;
        if (win.getComputedStyle(node).display === "none") {
          node.style.setProperty("display", "block", "important");
        }
      }
    }
  });

  return () => changed.forEach(({ node, hidden, style }) => {
    node.hidden = hidden;
    if (style === null) node.removeAttribute("style");
    else node.setAttribute("style", style);
  });
}

// Show one page and hide the course's other pages in the same frame, returning a function that undoes both
export function isolatePage(pages, page) {
  const hidden = [];

  pages.forEach((other) => {
    if (other === page || other.frame !== page.frame) return;
    other.elements.forEach((el) => {
      if (page.elements.some((own) => own.contains(el) || el.contains(own))) return;
      hidden.push({ el, style: el.getAttribute("style") });
      el.style.setProperty("display", "none", "important");
    });
  });

  const undoReveal = revealPage(page.elements);

  return () => {
    undoReveal();
    hidden.forEach(({ el, style }) => {
      if (style === null) el.removeAttribute("style");
      else el.setAttribute("style", style);
    });
  };
}

//----------------------------------
//  Text Measurements
//----------------------------------

// Get a page's readable text, leaving out code, form option lists, and media fallback text
function getText(elements) {
  return elements.map((el) => {
    const copy = el.cloneNode(true);
    copy.querySelectorAll("script, style, noscript, template, select, video, audio").forEach((n) => n.remove());
    return copy.textContent;
  }).join(" ");
}

// Count the words a learner can read on a page
function countWords(elements) {
  return getText(elements).trim().split(/\s+/).filter(Boolean).length;
}

// Find every match for a selector in a page's elements, including the elements themselves
function findAll(elements, selector) {
  return elements.flatMap((el) => [...(el.matches(selector) ? [el] : []), ...el.querySelectorAll(selector)]);
}

// Count headings below the page's own title, real lists, and highlighted terms
function measureStructure(elements) {
  const headings = findAll(elements, "h1, h2, h3, h4, h5, h6");
  const lists = findAll(elements, "ul, ol").filter((list) => list.querySelectorAll(":scope > li").length >= 2);

  return {
    headings: Math.max(headings.length - 1, 0),
    lists: lists.length,
    highlights: findAll(elements, "strong, b, mark").length
  };
}

//----------------------------------
//  Captions
//----------------------------------

// Turn a WebVTT or SRT timestamp like 00:01:15.000 or 00:01:15,000 into seconds
function toSeconds(stamp) {
  return stamp.trim().replace(",", ".").split(":").reduce((total, part) => total * 60 + parseFloat(part), 0);
}

// Read a WebVTT or SRT file into cues with their start, end, and lines of text, or null if it can't be read
async function readCaptions(url) {
  try {
    const response = await fetch(url);
    if (!response.ok) return null;

    const text = await response.text();
    const cues = [];

    text.replace(/\r/g, "").split(/\n\n+/).forEach((block) => {
      const rows = block.split("\n");
      const timing = rows.findIndex((row) => row.includes("-->"));
      if (timing === -1) return;

      const [start, end] = rows[timing].split("-->").map((side) => toSeconds(side.trim().split(/\s+/)[0]));
      const lines = rows.slice(timing + 1)
        .map((row) => row.replace(/<[^>]+>/g, "").trim())
        .filter(Boolean);

      cues.push({ start, end, lines });
    });
    return cues;
  } catch (err) {
    return null;
  }
}

//----------------------------------
//  Media Measurements
//----------------------------------

// Wait for a clip's length to load, giving up after a few seconds
function getDuration(media) {
  return new Promise((resolve) => {
    if (media.readyState >= 1 && isFinite(media.duration)) {
      resolve(media.duration);
      return;
    }

    const timer = setTimeout(() => resolve(null), 5000);
    const done = () => {
      clearTimeout(timer);
      resolve(isFinite(media.duration) ? media.duration : null);
    };

    media.addEventListener("loadedmetadata", done, { once: true });
    media.addEventListener("error", done, { once: true });
    media.preload = "metadata";
    media.load();
  });
}

// Pick what a marker should point at for a clip: the clip itself if it shows controls, or its custom player
function playerFor(media, elements) {
  const wrapper = media.parentElement;
  const showsItself = media.tagName === "VIDEO" || media.hasAttribute("controls");
  return showsItself || !wrapper || elements.includes(wrapper) ? media : wrapper;
}

// List each video and audio clip on a page with its file, length in minutes, and caption track
async function measureMedia(elements) {
  const clips = [];

  for (const media of findAll(elements, "video, audio")) {
    const seconds = await getDuration(media);
    const track = media.querySelector("track[kind='captions'], track[kind='subtitles'], track:not([kind])");
    const source = media.querySelector("source[data-original-src]");

    clips.push({
      element: playerFor(media, elements),
      type: media.tagName.toLowerCase(),
      path: media.getAttribute("data-original-src") || (source ? source.getAttribute("data-original-src") : null),
      minutes: seconds === null ? null : seconds / 60,
      captionsUrl: track ? track.getAttribute("src") : null,
      captions: track ? await readCaptions(track.getAttribute("src")) : null,
      captionsFormat: track ? (track.getAttribute("data-original-src") || "").split(".").pop().toLowerCase() : null
    });
  }
  return clips;
}

//----------------------------------
//  Activity Measurements
//----------------------------------

// Nav words that mark a button as course navigation, not an activity
const navWords = /^(next|previous|prev|back|continue|menu|close|finish course|all pages)$/i;

// Find media players: the wrapper around each clip, unless that wrapper is the whole page
function findPlayers(elements) {
  return findAll(elements, "audio, video")
    .map((media) => media.parentElement)
    .filter((wrapper) => wrapper && !elements.includes(wrapper));
}

// Check whether an element acts clickable without being a real control
function looksClickable(el) {
  const win = el.ownerDocument.defaultView;
  return win.getComputedStyle(el).cursor === "pointer"
    && !el.closest("a, button, input, select, textarea, summary, label")
    && !el.hasAttribute("tabindex")
    && !el.hasAttribute("role");
}

// Sort a page's interactive elements into the activity tiers
function measureActivity(elements) {
  const players = findPlayers(elements);
  const controls = findAll(elements, "input, select, textarea, button")
    .filter((el) => !players.some((p) => p.contains(el)) && !navWords.test(el.textContent.trim()));

  const fakeButtons = findAll(elements, "div, span, li").filter(looksClickable);

  return {
    doing: controls.length + fakeButtons.length,
    fakeButtons: fakeButtons.length,
    fakeElements: fakeButtons,
    revealing: findAll(elements, "details, [aria-expanded], [role='tab']").length,
    embedded: findAll(elements, "canvas, iframe, object, embed").length
  };
}

//----------------------------------
//  Narration Overlap
//----------------------------------

// Break text into lowercase words without punctuation
function toWords(text) {
  return text.toLowerCase().replace(/[^a-z0-9'\s]/g, " ").split(/\s+/).filter(Boolean);
}

// Count the page words that repeat the narration
function countOverlap(pageText, narration) {
  const spoken = toWords(narration);
  const phrases = new Set();
  for (let i = 0; i + 3 <= spoken.length; i++) {
    phrases.add(spoken.slice(i, i + 3).join(" "));
  }

  const words = toWords(pageText);
  const matched = new Array(words.length).fill(false);
  for (let i = 0; i + 3 <= words.length; i++) {
    if (phrases.has(words.slice(i, i + 3).join(" "))) {
      matched[i] = matched[i + 1] = matched[i + 2] = true;
    }
  }
  return matched.filter(Boolean).length;
}

//----------------------------------
//  Images
//----------------------------------

// Alt text that says nothing useful: a generic word or a file name
const weakAlt = /^(image|img|photo|picture|graphic|icon|untitled|.+\.(png|jpe?g|gif|webp|svg))$/i;

// Record each image's alt text and how its real size compares to the size it's shown at
function measureImages(elements) {
  return findAll(elements, "img").map((img) => {
    const alt = img.getAttribute("alt");
    return {
      element: img,
      path: img.getAttribute("data-original-src"),
      alt: alt === null ? "missing" : alt.trim() === "" ? "decorative" : weakAlt.test(alt.trim()) ? "weak" : "ok",
      altText: alt,
      naturalWidth: img.naturalWidth,
      shownWidth: Math.round(img.getBoundingClientRect().width)
    };
  });
}

//----------------------------------
//  Links, Fonts, and Page Basics
//----------------------------------

// List links in the lesson that go to other websites
function findOutsideLinks(elements) {
  return findAll(elements, "a[href]").filter((a) => /^https?:\/\//i.test(a.getAttribute("href")));
}

// Find the largest block of text on a page, for notes about the page's text as a whole
function findMainText(elements) {
  const blocks = findAll(elements, "p, li, blockquote, td");
  if (blocks.length === 0) return elements[0];
  return blocks.reduce((a, b) => (b.textContent.length > a.textContent.length ? b : a));
}

// List the different font families used by the page's visible text, with the first element that uses each one
function measureFonts(elements) {
  const families = new Map();

  findAll(elements, "p, li, h1, h2, h3, h4, h5, h6, span, a, button, label, td, th").forEach((el) => {
    if (!el.textContent.trim()) return;
    const win = el.ownerDocument.defaultView;
    const first = win.getComputedStyle(el).fontFamily.split(",")[0].replace(/["']/g, "").trim().toLowerCase();
    if (!families.has(first)) families.set(first, el);
  });
  return Array.from(families).map(([family, element]) => ({ family, element }));
}

// Find places where headings skip a level, such as h2 straight to h4
function findHeadingSkips(elements) {
  const skips = [];
  let last = 0;

  findAll(elements, "h1, h2, h3, h4, h5, h6").forEach((h) => {
    const level = Number(h.tagName[1]);
    if (last && level > last + 1) skips.push({ from: "h" + last, to: "h" + level, element: h });
    last = level;
  });
  return skips;
}

// Find the smallest element that contains every element in a list, so one outline can cover them all
function commonParent(elements) {
  if (elements.length === 0) return null;
  let parent = elements[0];
  while (parent && !elements.every((el) => parent.contains(el))) {
    parent = parent.parentElement;
  }
  return parent;
}

//----------------------------------
//  Contrast and Names
//----------------------------------

// Turn a CSS color like rgb(1, 2, 3) or rgba(1, 2, 3, 0.5) into numbers
function parseColor(value) {
  const parts = value.match(/[\d.]+/g);
  if (!parts) return null;
  const [r, g, b, a = 1] = parts.map(Number);
  return { r, g, b, a };
}

// Work out a color's brightness the way WCAG defines it
function luminance({ r, g, b }) {
  const channel = (c) => {
    c /= 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

// Find the first solid background behind an element, or white if there isn't one
function backgroundOf(el) {
  const win = el.ownerDocument.defaultView;
  for (let node = el; node; node = node.parentElement) {
    const color = parseColor(win.getComputedStyle(node).backgroundColor);
    if (color && color.a === 1) return color;
  }
  return { r: 255, g: 255, b: 255, a: 1 };
}

// Find text below the WCAG minimum contrast: 4.5 to 1, or 3 to 1 for large text
function findLowContrast(elements) {
  const low = [];

  findAll(elements, "p, li, h1, h2, h3, h4, h5, h6, span, a, button, label, td, th, summary").forEach((el) => {
    const hasOwnText = Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.textContent.trim());
    if (!hasOwnText) return;

    const style = el.ownerDocument.defaultView.getComputedStyle(el);
    const text = parseColor(style.color);
    if (!text) return;

    const [light, dark] = [luminance(text), luminance(backgroundOf(el))].sort((a, b) => b - a);
    const ratio = (light + 0.05) / (dark + 0.05);
    const size = parseFloat(style.fontSize);
    const large = size >= 24 || (Number(style.fontWeight) >= 700 && size >= 18.66);
    const minimum = large ? 3 : 4.5;

    if (ratio < minimum) {
      low.push({ element: el, text: el.textContent.trim().slice(0, 40), ratio: Math.round(ratio * 10) / 10, minimum });
    }
  });
  return low;
}

// Find buttons, links, and form fields that have no name a screen reader can announce
function findUnnamedControls(elements) {
  return findAll(elements, "button, a[href], input:not([type='hidden']), select, textarea, [role='button']")
    .filter((el) => {
      if (el.textContent.trim()) return false;
      if (el.getAttribute("aria-label") || el.getAttribute("aria-labelledby") || el.getAttribute("title")) return false;
      if (el.querySelector("img[alt]:not([alt=''])")) return false;
      if (el.labels && el.labels.length) return false;
      if (el.tagName === "INPUT" && /^(button|submit|reset)$/i.test(el.type) && el.value) return false;
      return true;
    })
    .map((el) => ({ element: el, tag: el.tagName.toLowerCase(), html: el.outerHTML.slice(0, 80) }));
}

//----------------------------------
//  Page Weight
//----------------------------------

// List the files a page loads, such as images, media, and captions, with their sizes in bytes and the first element that uses each one
function measureFiles(elements) {
  const found = new Map();

  findAll(elements, "[data-original-src], [data-original-poster]").forEach((el) => {
    ["data-original-src", "data-original-poster"].forEach((attr) => {
      const path = el.getAttribute(attr);
      if (path && !found.has(path)) found.set(path, el.tagName === "TRACK" ? el.parentElement : el);
    });
  });

  return Array.from(found).map(([path, element]) => ({ path, bytes: getFileSize(path), element }));
}

// List links to other course pages, with the link element for each
function findPageLinks(elements) {
  return findAll(elements, "a[data-original-href]")
    .filter((a) => /\.html?$/i.test(a.getAttribute("data-original-href")))
    .map((a) => ({ path: a.getAttribute("data-original-href"), element: a }));
}

//----------------------------------
//  Measuring
//----------------------------------

// Measure every page and return plain facts, calling onProgress after each page so the progress bar can update
export async function measureCourse(pages, onProgress = () => {}) {
  const results = [];

  for (const [i, page] of pages.entries()) {
    const restore = revealPage(page.elements);
    const media = await measureMedia(page.elements);
    const narration = media.flatMap((m) => m.captions || []).flatMap((c) => c.lines).join(" ");
    const outsideLinks = findOutsideLinks(page.elements);

    results.push({
      number: page.number,
      title: page.title,
      words: countWords(page.elements),
      structure: measureStructure(page.elements),
      media,
      activity: measureActivity(page.elements),
      images: measureImages(page.elements),
      narrationOverlap: narration ? countOverlap(getText(page.elements), narration) : null,
      outsideLinks: outsideLinks.length,
      outsideLinksTarget: commonParent(outsideLinks),
      mainText: findMainText(page.elements),
      fonts: measureFonts(page.elements),
      headingSkips: findHeadingSkips(page.elements),
      language: page.elements[0].ownerDocument.documentElement.getAttribute("lang") || null,
      lowContrast: findLowContrast(page.elements),
      unnamedControls: findUnnamedControls(page.elements),
      files: measureFiles(page.elements),
      brokenLinks: findPageLinks(page.elements)
    });

    restore();
    onProgress(i + 1);
  }
  return results;
}

//----------------------------------
//  Shared Rules
//----------------------------------

// Check whether a page has anything that breaks up its text: headings, lists, highlighted terms, or reveals
function hasStructure(page) {
  const { headings, lists, highlights } = page.structure;
  return headings + lists + highlights + page.activity.revealing > 0;
}

// Check whether a page's fixed text mostly repeats its narration
function repeatsNarration(page) {
  return page.narrationOverlap >= 30 && page.narrationOverlap >= page.words * 0.5;
}

//----------------------------------
//  Learning Design Notes
//----------------------------------

// Build a note in the shared Observation, Possible impact, What to try, and Based on format, with the element it's about
function makeNote(topic, page, title, observation, impact, tryThis, basedOn, target = null) {
  return { topic, page, title, observation, impact, tryThis, basedOn, target };
}

// Write the learning design notes for one page
function learningNotes(page, limits) {
  const notes = [];
  const n = page.number;

  if (page.words >= limits.textHigh) {
    notes.push(makeNote("density", n, "About " + page.words + " words on this page",
      "About " + page.words + " words appear on this page.",
      "Long passages can make information harder to find, especially when several ideas are presented together.",
      "Review whether all of the text supports the page's goal, and whether some of it could move elsewhere.",
      "Mayer's Coherence Principle", page.mainText));
  }

  if (page.outsideLinks >= 4) {
    notes.push(makeNote("density", n, page.outsideLinks + " outside links in the lesson",
      page.outsideLinks + " links to other websites appear in the main text.",
      "Links in the middle of a lesson can draw learners' attention away before they finish reading.",
      "Review whether each link needs to sit in the lesson text, or whether some could be grouped elsewhere, such as a Resources page.",
      "Mayer's Coherence Principle", page.outsideLinksTarget));
  }

  if (page.words >= limits.textMedium && !hasStructure(page)) {
    notes.push(makeNote("structure", n, page.words + " words with no headings or lists",
      page.words + " words appear with no headings, lists, or highlighted terms.",
      "Headings and lists help learners see how ideas are organized and find key concepts.",
      "Consider whether headings, a list, or highlighted key terms would make the main points easier to find.",
      "Mayer's Signaling Principle", page.mainText));
  }

  if (page.fonts.length >= 3) {
    notes.push(makeNote("structure", n, page.fonts.length + " font families on this page",
      "This page uses " + page.fonts.length + " font families.",
      "Mixing many fonts makes a page feel busy and harder to scan.",
      "Try sticking to one or two.",
      "Common visual design practices", page.fonts[2].element));
  }

  page.media.forEach((clip) => {
    if (clip.minutes !== null && clip.minutes >= limits.mediaHigh) {
      const length = Math.round(clip.minutes);
      const kind = clip.type === "video" ? "video" : "audio clip";
      const took = clip.type === "video" ? "watched" : "heard";
      notes.push(makeNote("length", n, length + "-minute " + kind,
        "One continuous " + kind + " runs " + length + " minutes.",
        "Long clips may be harder to work through when learners have few opportunities to pause and reflect.",
        "Review whether the clip has natural breaks where it could be split into shorter clips, or where learners could stop to reflect on what they've " + took + ".",
        "Mayer's Segmenting Principle", clip.element));
    }
  });

  if (repeatsNarration(page)) {
    notes.push(makeNote("overlap", n, "On-page text repeats the narration",
      "About " + page.narrationOverlap + " words of fixed text match the narration almost word for word. This is separate from the captions.",
      "Reading and hearing the same words at the same time can compete for attention rather than reinforce the message.",
      "Consider keeping only key words on the page and letting the narration handle the rest.",
      "Mayer's Redundancy Principle", page.mainText));
  }

  return notes;
}

//----------------------------------
//  Technical Notes
//----------------------------------

// Write the files, links, accessibility, and caption notes for one page
function technicalNotes(page, missingPaths, where) {
  const notes = [];
  const n = page.number;

  page.files.filter((f) => missingPaths.has(f.path)).forEach((f) => {
    notes.push(makeNote("files", n, "Missing file: " + f.path,
      "The page points to " + f.path + ", which isn't in " + where + ".",
      "Learners will see a broken image or missing content.",
      "Add the file to " + where + " or remove the reference.",
      "Common course packaging practices", f.element));
  });

  page.brokenLinks.filter((link) => missingPaths.has(link.path)).forEach((link) => {
    notes.push(makeNote("files", n, "Broken link: " + link.path,
      "The page links to " + link.path + ", which isn't in " + where + ".",
      "Learners who follow the link will reach an error page.",
      "Fix the link, or add the missing page to " + where + ".",
      "Common course packaging practices", link.element));
  });

  page.images.filter((img) => img.alt === "missing" || img.alt === "weak").forEach((img) => {
    const said = img.alt === "missing" ? "missing" : "\"" + img.altText + "\"";
    notes.push(makeNote("a11y", n, "Alt text is " + (img.alt === "missing" ? "missing" : "too vague"),
      "The alt text for " + img.path + " is " + said + ".",
      "Screen reader users miss what the image shows.",
      "Describe what the image shows in a sentence or two. If it's purely decorative, give it empty alt text instead.",
      "WCAG 2.2, Success Criterion 1.1.1 (Non-text Content)", img.element));
  });

  if (page.lowContrast.length > 0) {
    const worst = page.lowContrast.reduce((a, b) => (a.ratio < b.ratio ? a : b));
    notes.push(makeNote("a11y", n, "Text contrast is low",
      "Text contrast is " + worst.ratio + " to 1. The usual minimum is " + worst.minimum + " to 1.",
      "Low contrast is hard to read for many people, especially on bright screens.",
      "Darken the text or lighten the background.",
      "WCAG 2.2, Success Criterion 1.4.3 (Contrast Minimum)", worst.element));
  }

  if (page.activity.fakeButtons > 0) {
    const first = page.activity.fakeElements[0];
    notes.push(makeNote("a11y", n, "Clickable items may not work with a keyboard",
      page.activity.fakeButtons + " clickable items aren't buttons or links, so they may not be reachable with a keyboard.",
      "Keyboard and switch users may not be able to use them.",
      "Use real buttons or links, or add keyboard support.",
      "WCAG 2.2, Success Criterion 2.1.1 (Keyboard)", first.parentElement || first));
  }

  if (page.unnamedControls.length > 0) {
    const count = page.unnamedControls.length;
    notes.push(makeNote("a11y", n, count === 1 ? "A button has no name" : count + " buttons have no name",
      count + (count === 1 ? " control has" : " controls have") + " no text or label a screen reader can announce.",
      "Screen reader users hear only \"button\" and can't tell what it does.",
      "Add visible text or an aria-label that describes what the control does.",
      "WCAG 2.2, Success Criterion 4.1.2 (Name, Role, Value)", page.unnamedControls[0].element));
  }

  page.headingSkips.forEach((skip) => {
    notes.push(makeNote("a11y", n, "Headings skip a level",
      "Headings jump from " + skip.from + " to " + skip.to + ".",
      "Screen reader users rely on heading order to understand how a page is organized.",
      "Use heading levels in order without skipping.",
      "Common accessibility practices", skip.element));
  });

  if (n === 1 && !page.language) {
    notes.push(makeNote("a11y", n, "No page language",
      "The course doesn't declare its language.",
      "Screen readers may pronounce the text incorrectly.",
      "Add a language attribute to the page, such as lang=\"en\".",
      "WCAG 2.2, Success Criterion 3.1.1 (Language of Page)"));
  }

  if (page.outsideLinks > 0) {
    notes.push(makeNote("files", n, page.outsideLinks + " outside links to review",
      page.outsideLinks + " links go to other websites, which can't be checked from the browser.",
      "Outside pages move or disappear over time.",
      "Open each link before launch to confirm it still works.",
      "Common web publishing practices", page.outsideLinksTarget));
  }

  page.media.forEach((clip) => notes.push(...captionNotes(clip, n)));
  return notes;
}

// Write the caption notes for one clip
function captionNotes(clip, n) {
  const notes = [];
  const minutes = clip.minutes === null ? "" : Math.round(clip.minutes) + "-minute ";

  if (!clip.captionsUrl) {
    const isVideo = clip.type === "video";
    const note = makeNote("captions", n, isVideo ? "Video has no captions" : "Audio has no captions or transcript",
      "The " + minutes + (isVideo ? "video has no captions." : "audio has no captions or transcript."),
      "Learners who are deaf or hard of hearing, or who can't play sound, miss this content.",
      isVideo ? "Add a captions file." : "Add a captions file or a transcript.",
      isVideo ? "WCAG 2.2, Success Criterion 1.2.2 (Captions, Prerecorded)" : "WCAG 2.2, Success Criterion 1.2.1 (Audio-only and Video-only)",
      clip.element);
    note.also = "Without captions or a transcript, the narration can't be compared with the text on this page.";
    notes.push(note);
    return notes;
  }

  if (clip.captionsFormat === "srt") {
    notes.push(makeNote("captions", n, "Captions are in SRT format",
      "The captions file is SRT, which browsers don't show in a standard video or audio player.",
      "Learners may see no captions at all.",
      "Convert the file to WebVTT (.vtt).",
      "WCAG 2.2, Success Criterion 1.2.2 (Captions, Prerecorded)", clip.element));
  }

  if (!clip.captions) return notes;

  const longLines = clip.captions.flatMap((c) => c.lines).filter((line) => line.length > captionLimits.lineLength);
  if (longLines.length > 0) {
    notes.push(makeNote("captions", n, longLines.length + " caption lines run long",
      longLines.length + " caption lines run past " + captionLimits.lineLength + " characters.",
      "Long lines are harder to finish reading before the caption changes.",
      "Split each long line across two lines.",
      "Common captioning guidelines", clip.element));
  }

  const tall = clip.captions.filter((c) => c.lines.length > captionLimits.lines).length;
  if (tall > 0) {
    notes.push(makeNote("captions", n, tall + " captions show too many lines",
      tall + " captions show more than " + captionLimits.lines + " lines at once.",
      "Tall captions cover more of the picture and take longer to read.",
      "Break them into shorter captions.",
      "Common captioning guidelines", clip.element));
  }

  const fast = clip.captions.filter((c) => {
    const seconds = c.end - c.start;
    return seconds > 0 && c.lines.join(" ").length / seconds > captionLimits.charsPerSecond;
  }).length;
  if (fast > 0) {
    notes.push(makeNote("captions", n, fast + " captions move fast",
      fast + " captions show more than " + captionLimits.charsPerSecond + " characters per second.",
      "Fast captions are hard to read before they disappear.",
      "Keep each caption on screen longer, or shorten the text.",
      "Common captioning guidelines", clip.element));
  }

  return notes;
}

//----------------------------------
//  Page Weight Notes
//----------------------------------

// Show a byte count as KB or MB
function formatSize(bytes) {
  return bytes >= 1048576 ? (bytes / 1048576).toFixed(1) + " MB" : Math.round(bytes / 1024) + " KB";
}

// Write one note per heavy file, then a page note only if no single file explains the weight
function weightNotes(page) {
  const notes = [];
  const n = page.number;
  let explained = 0;

  page.files.filter((f) => f.bytes !== null).forEach((f) => {
    const ext = f.path.split(".").pop().toLowerCase();
    const img = page.images.find((i) => i.path === f.path);
    const clip = page.media.find((c) => c.path === f.path);
    let note = null;

    if (ext === "gif" && f.bytes > weightLimits.gifKB * 1024) {
      note = makeNote("weight", n, "Large animated GIF: " + f.path,
        f.path + " is " + formatSize(f.bytes) + ".",
        "Animated GIFs are much larger than video of the same clip, and they slow the page down.",
        "Convert the GIF to a short MP4 or WebM video, set to loop if needed.",
        "Common web performance practices", f.element);
    } else if (img) {
      const tooBig = f.bytes > weightLimits.imageKB * 1024;
      const tooWide = img.shownWidth > 0 && img.naturalWidth > img.shownWidth * 2.5;
      if (tooBig || tooWide) {
        const facts = [];
        if (tooBig) facts.push("is " + formatSize(f.bytes));
        if (tooWide) facts.push("is " + img.naturalWidth + " pixels wide but shown at about " + img.shownWidth);
        note = makeNote("weight", n, "Large image: " + f.path,
          f.path + " " + facts.join(", and ") + ".",
          "Large images can make a page slow to load, especially on slower networks and mobile devices.",
          tooWide ? "Scale the image down to its display size, then compress it." : "Compress the image, or save it in a smaller format like WebP or JPEG.",
          "Common web performance practices", img.element);
      }
    } else if (clip && clip.type === "video" && f.bytes > weightLimits.videoMB * 1048576) {
      note = makeNote("weight", n, "Large video: " + f.path,
        f.path + " is " + formatSize(f.bytes) + ".",
        "Large videos are slow to load and make the course take longer to upload.",
        "Consider hosting the video on a streaming platform and embedding it, or export it at a lower resolution or bitrate.",
        "Common web performance practices", clip.element);
    } else if (clip && clip.type === "audio" && (ext === "wav" || (clip.minutes && f.bytes / 1048576 / clip.minutes > weightLimits.audioMBPerMinute))) {
      note = makeNote("weight", n, "Large audio file: " + f.path,
        f.path + " is " + formatSize(f.bytes) + (ext === "wav" ? ", saved as WAV." : "."),
        "Large audio files are slow to load and make the course take longer to upload.",
        "Save the audio in a compressed format like MP3 or AAC.",
        "Common web performance practices", clip.element);
    }

    if (note) {
      notes.push(note);
      explained += f.bytes;
    }
  });

  const total = page.files.reduce((sum, f) => sum + (f.bytes || 0), 0);
  if (total > weightLimits.pageMB * 1048576 && explained < total / 2) {
    notes.push(makeNote("weight", n, "Heavy page",
      "This page loads " + formatSize(total) + " in total.",
      "Pages that load a lot at once can be slow, especially on mobile devices.",
      "Look for the largest files on the page and compress or resize them first.",
      "Common web performance practices"));
  }

  return notes;
}

//----------------------------------
//  Package Notes
//----------------------------------

// Write the notes about the course package as a whole, shown above the patterns
function packageNotes(course) {
  const notes = [];
  if (!course) return notes;

  if (course.size > weightLimits.packageMB * 1048576) {
    notes.push(makeNote("weight", 0, "Large package",
      "The whole course package is " + formatSize(course.size) + ".",
      "Some LMSs limit upload size, and large packages take longer to upload and launch.",
      "Compress the largest media files, and remove any files the course doesn't use.",
      "Common course packaging practices"));
  }

  const m = course.manifest;
  if (course.source !== "scorm" || !m) return notes;

  const scorm = (title, observation, impact, tryThis) =>
    notes.push(makeNote("scorm", 0, title, observation, impact, tryThis, "SCORM packaging requirements (ADL)"));

  if (course.nested) {
    scorm("Manifest is inside a folder",
      "imsmanifest.xml sits at " + course.manifestPath + ", not at the top of the zip.",
      "Most LMSs look for the manifest at the top level and may reject the package.",
      "Zip the course's contents directly, not the folder that holds them.");
  }
  if (!m.valid) {
    scorm("Manifest can't be read",
      "imsmanifest.xml isn't valid XML.",
      "An LMS may reject the package or fail to launch the course.",
      "Check the manifest for typos or unclosed tags, or export the package again.");
    return notes;
  }
  if (!m.version) {
    scorm("No SCORM version declared",
      "The manifest doesn't declare a SCORM version.",
      "Some LMSs use the version to decide how to run the course.",
      "Add a schemaversion, such as 1.2 or 2004 4th Edition.");
  }
  if (!course.launchFromManifest) {
    scorm("Launch page not found from the manifest",
      "The manifest's launch page couldn't be found, so " + course.launchPath + " was reviewed instead.",
      "An LMS may fail to launch the course.",
      "Check that the manifest's resource points to a file in the package.");
  }
  if (m.brokenItems.length > 0) {
    scorm("Manifest items point to missing resources",
      m.brokenItems.length + " items in the manifest point to resources that don't exist.",
      "Those items may not launch in an LMS.",
      "Check each item's identifierref against the resource identifiers.");
  }
  m.listedFiles.filter((path) => !course.files.has(path)).forEach((path) => {
    scorm("Manifest lists a file that isn't in the package",
      "imsmanifest.xml lists " + path + " as part of the course, but the file isn't in the zip.",
      "Some LMSs check the file list when the package is uploaded and may show errors or reject it.",
      "Add the file to the package, or remove it from the manifest's file list.");
  });

  return notes;
}

//----------------------------------
//  Effort Levels
//----------------------------------

// Names for each effort level, from 0 to 2
const levelNames = ["Low", "Medium", "High"];

// Rate one page: the heavier of text or media, plus one level for dense text with no structure, capped at High
function rateEffort(page, limits) {
  const textLevel = page.words >= limits.textHigh ? 2 : page.words >= limits.textMedium ? 1 : 0;

  const longest = Math.max(0, ...page.media.map((m) => m.minutes || 0));
  const mediaLevel = longest >= limits.mediaHigh ? 2 : longest >= limits.mediaMedium ? 1 : 0;

  let level = Math.max(textLevel, mediaLevel);

  if (page.words >= limits.textMedium && !hasStructure(page)) {
    level += 1;
  }

  if (repeatsNarration(page)) {
    level += 1;
  }

  return Math.min(level, 2);
}

//----------------------------------
//  Patterns
//----------------------------------

// Find runs of pages that match a test, keeping only runs at least a given length
function findRuns(pages, matches, minLength) {
  const runs = [];
  let start = null;

  pages.forEach((page, i) => {
    if (matches(page)) {
      if (start === null) start = i;
    } else {
      if (start !== null && i - start >= minLength) runs.push([pages[start].number, pages[i - 1].number]);
      start = null;
    }
  });

  if (start !== null && pages.length - start >= minLength) {
    runs.push([pages[start].number, pages[pages.length - 1].number]);
  }
  return runs;
}

// Find high-effort runs and runs without an activity, with their note copy
function findPatterns(measured, rated, limits) {
  const patterns = [];

  findRuns(rated, (p) => p.level === 2, 2).forEach(([start, end]) => {
    const count = end - start + 1;
    patterns.push({
      type: "high-effort", start, end, count,
      label: count + " high-effort pages in a row",
      observation: "Pages " + start + " to " + end + " are each rated high effort, one after another.",
      impact: "Several high-effort pages in a row can leave little room to process one idea before the next arrives.",
      tryThis: "Review the sequence for natural breaks. A brief recap, reflection, or change of pace may help learners process the material.",
      basedOn: "Mayer's Segmenting Principle"
    });
  });

  const noActivity = (p) => p.activity.doing + p.activity.embedded === 0;
  findRuns(measured, noActivity, limits.run).forEach(([start, end]) => {
    const count = end - start + 1;
    patterns.push({
      type: "no-activity", start, end, count,
      label: count + " pages without an activity",
      observation: "From page " + start + " to page " + end + ", none of the pages include a question, choice, or other learner activity.",
      impact: "Long stretches of reading, watching, or listening can make it harder for learners to stay engaged and apply what they learn.",
      tryThis: "Look for a point in the sequence where a question, choice, or reflection could fit naturally.",
      basedOn: "Generative learning research (Fiorella and Mayer)"
    });
  });

  return patterns;
}

//----------------------------------
//  Review
//----------------------------------

// Turn measurements into a review for the chosen learner experience
export function buildReview(measured, experience, { missing = [], course = null } = {}) {
  const limits = thresholds[experience];
  const source = course ? course.source : "zip";
  const missingPaths = source === "file" ? new Set() : new Set(missing.map((m) => m.path));
  const where = source === "scorm" ? "the package" : "the zip";

  const pages = measured.map((page) => {
    const level = rateEffort(page, limits);
    return { number: page.number, title: page.title, level, levelName: levelNames[level] };
  });

  const notes = measured.flatMap((page) => [
    ...learningNotes(page, limits),
    ...technicalNotes(page, missingPaths, where),
    ...weightNotes(page)
  ]);

  if (source === "file" && missing.length > 0) {
    notes.unshift(makeNote("files", 1, "Images and media couldn't be checked",
      "Only the HTML file was uploaded, so the " + missing.length + " images and media files it uses couldn't be checked.",
      "Missing files, file sizes, and caption checks may be incomplete.",
      "To check everything, upload the course folder as a zip.",
      "Common course packaging practices"));
  }

  return {
    pages,
    patterns: findPatterns(measured, pages, limits),
    packageNotes: packageNotes(course),
    notes
  };
}
