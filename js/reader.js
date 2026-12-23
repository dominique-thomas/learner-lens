/*
  Project: Learner Lens
  Description: Unzips a course, reads its manifest, and splits it into pages
  Author: Dominique Thomas (github.com/dominique-thomas)
  Usage: Publicly accessible for demonstration and educational reference. Viewing is permitted; reuse, modification, or redistribution requires prior written permission.
*/

//----------------------------------
//  Errors
//----------------------------------

// An error with a message written for the person using Learner Lens, safe to show on screen
export class CourseError extends Error {}

//----------------------------------
//  Global Variables
//----------------------------------

// Folders that zip tools add but aren't part of the course
const ignoredPaths = ["__MACOSX/", ".DS_Store"];

//----------------------------------
//  Course Reading
//----------------------------------

// Read an uploaded HTML file or zip and return its pages and files
export async function readCourse(file) {
  const name = file.name.toLowerCase();

  if (name.endsWith(".zip")) {
    return readZip(file);
  }

  if (name.endsWith(".html") || name.endsWith(".htm")) {
    return {
      source: "file",
      size: file.size,
      files: new Map([[file.name, file]]),
      manifestPath: null,
      nested: false,
      manifest: null,
      launchPath: file.name,
      launchQuery: "",
      launchFromManifest: false,
      pageFiles: [file.name],
      player: null
    };
  }

  throw new CourseError("This file type isn't supported. Choose an HTML file or a SCORM .zip package.");
}

// Unzip a package and find its manifest
async function readZip(file) {
  let zip;
  try {
    zip = await JSZip.loadAsync(file);
  } catch (err) {
    console.error(err);
    throw new CourseError("This zip file couldn't be opened. It may be damaged. Try exporting or zipping the course again.");
  }

  const files = new Map();
  zip.forEach((path, entry) => {
    const ignored = ignoredPaths.some((p) => path.includes(p));
    if (!entry.dir && !ignored) {
      files.set(path, entry);
    }
  });

  if (files.size === 0) {
    throw new CourseError("This zip file is empty.");
  }

  const player = detectPlayer(files);
  const manifestPath = findManifest(files);
  const manifest = manifestPath ? await readManifest(files, manifestPath) : null;

  let launchPath = manifest && manifest.launchPath && files.has(manifest.launchPath) ? manifest.launchPath : null;
  const launchFromManifest = !!launchPath;
  const launchQuery = launchFromManifest ? manifest.launchQuery : "";

  if (!launchPath) {
    launchPath = findLaunchPage(files);
  }
  if (!launchPath) {
    throw new CourseError("No HTML pages were found in this zip, so there's nothing to review.");
  }

  const fromManifest = manifest && manifest.itemPaths ? manifest.itemPaths.filter((p) => files.has(p)) : [];
  const pageFiles = fromManifest.length >= 2 ? fromManifest : await followLinks(files, launchPath);

  return {
    source: manifestPath ? "scorm" : "zip",
    size: file.size,
    files,
    manifestPath,
    nested: manifestPath ? manifestPath.includes("/") : false,
    manifest,
    launchPath,
    launchQuery,
    launchFromManifest,
    pageFiles,
    player
  };
}

// Fallback launch page: index.html closest to the root, then the first HTML file closest to the root
function findLaunchPage(files) {
  const html = Array.from(files.keys())
    .filter((p) => /\.html?$/i.test(p))
    .sort((a, b) => a.split("/").length - b.split("/").length);

  return html.find((p) => /(^|\/)index\.html?$/i.test(p)) || html[0] || null;
}

// Find imsmanifest.xml at the root, or one folder down if the course was zipped in its parent folder
function findManifest(files) {
  if (files.has("imsmanifest.xml")) {
    return "imsmanifest.xml";
  }
  for (const path of files.keys()) {
    if (path.toLowerCase().endsWith("imsmanifest.xml")) {
      return path;
    }
  }
  return null;
}

// Recognize course tools whose pages are drawn by their own player, which Learner Lens can't review yet
function detectPlayer(files) {
  const paths = Array.from(files.keys());

  if (paths.some((p) => /(^|\/)lib\/rise\//i.test(p) || /(^|\/)scormcontent\/runtime-data\.js$/i.test(p))) {
    return "Articulate Rise";
  }
  if (paths.some((p) => /(^|\/)story_content\//i.test(p) || /(^|\/)story\.html$/i.test(p))) {
    return "Articulate Storyline";
  }
  return null;
}

//----------------------------------
//  Manifest
//----------------------------------

// Read imsmanifest.xml into plain facts: title, version, launch page, page order, and the files it lists
async function readManifest(files, manifestPath) {
  const text = await readFile(files.get(manifestPath), "string");
  const xml = new DOMParser().parseFromString(text, "application/xml");
  const base = manifestPath.includes("/") ? manifestPath.slice(0, manifestPath.lastIndexOf("/") + 1) : "";

  if (xml.getElementsByTagName("parsererror").length > 0) {
    return { valid: false, title: null, version: null, launchPath: null, launchQuery: "", itemPaths: [], listedFiles: [], brokenItems: [] };
  }

  const byTag = (tag) => Array.from(xml.getElementsByTagNameNS("*", tag));
  const schema = byTag("schemaversion")[0];
  const version = schema ? schema.textContent.trim() : null;

  const resources = new Map(byTag("resource").map((r) => [r.getAttribute("identifier"), r]));

  const listedFiles = [];
  resources.forEach((r) => {
    Array.from(r.getElementsByTagNameNS("*", "file")).forEach((f) => {
      listedFiles.push(base + f.getAttribute("href"));
    });
  });

  const organizations = byTag("organizations")[0];
  const defaultId = organizations ? organizations.getAttribute("default") : null;
  const org = byTag("organization").find((o) => o.getAttribute("identifier") === defaultId) || byTag("organization")[0];
  const orgTitle = org ? Array.from(org.children).find((c) => c.localName === "title") : null;
  const title = orgTitle && orgTitle.textContent.trim() ? orgTitle.textContent.trim() : null;

  const brokenItems = [];
  const itemPaths = [];
  let launchPath = null;
  let launchQuery = "";

  if (org) {
    Array.from(org.getElementsByTagNameNS("*", "item")).forEach((item) => {
      const ref = item.getAttribute("identifierref");
      if (!ref) return;

      const res = resources.get(ref);
      if (!res) {
        brokenItems.push(ref);
        return;
      }

      const href = res.getAttribute("href") || "";
      if (!href) return;

      const full = href + (item.getAttribute("parameters") || "");
      const path = base + full.split(/[?#]/)[0];
      if (!itemPaths.includes(path)) itemPaths.push(path);

      if (!launchPath) {
        launchPath = path;
        launchQuery = full.slice(full.split(/[?#]/)[0].length);
      }
    });
  }

  return { valid: true, title, version, launchPath, launchQuery, itemPaths, listedFiles, brokenItems };
}

//----------------------------------
//  Files and Paths
//----------------------------------

// Read a file from the course, whether it came from the zip or was uploaded on its own
async function readFile(entry, as) {
  if (entry instanceof File) {
    return as === "string" ? entry.text() : entry.arrayBuffer();
  }
  return entry.async(as);
}

// File types the browser needs to know to show each file correctly
const mimeTypes = {
  html: "text/html", htm: "text/html", css: "text/css", js: "text/javascript",
  json: "application/json", vtt: "text/vtt", svg: "image/svg+xml",
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp",
  mp4: "video/mp4", webm: "video/webm", mp3: "audio/mpeg", m4a: "audio/mp4", wav: "audio/wav",
  woff: "font/woff", woff2: "font/woff2", pdf: "application/pdf"
};

// Blob URLs already made, so each file is only unpacked once
const blobUrls = new Map();

// File sizes in bytes, recorded as each file is unpacked
const fileSizes = new Map();

// Turn a reference like "../images/a.png" into a zip path, or null if it points outside the course
function resolvePath(fromPath, ref) {
  if (!ref || /^(https?:|data:|blob:|mailto:|tel:|javascript:|#|\/\/)/i.test(ref.trim())) {
    return null;
  }

  let clean = ref.trim().split(/[?#]/)[0];
  try {
    clean = decodeURIComponent(clean);
  } catch {
    // A stray "%" that isn't an encoded character; keep the path as written
  }
  const parts = fromPath.split("/").slice(0, -1);

  clean.split("/").forEach((part) => {
    if (part === "..") parts.pop();
    else if (part && part !== ".") parts.push(part);
  });

  return parts.join("/");
}

// Get a blob URL for a file in the zip, unpacking it the first time it's needed
async function getBlobUrl(files, path) {
  if (blobUrls.has(path)) return blobUrls.get(path);

  const ext = path.split(".").pop().toLowerCase();
  const data = await readFile(files.get(path), "arraybuffer");
  const url = URL.createObjectURL(new Blob([data], { type: mimeTypes[ext] || "application/octet-stream" }));

  fileSizes.set(path, data.byteLength);
  blobUrls.set(path, url);
  return url;
}

// Look up a file's size in bytes, or null if it hasn't been unpacked
export function getFileSize(path) {
  return fileSizes.has(path) ? fileSizes.get(path) : null;
}

// Release every blob URL when a new review starts, so memory is freed
export function clearBlobUrls() {
  blobUrls.forEach((url) => URL.revokeObjectURL(url));
  fileSizes.clear();
  blobUrls.clear();
}

// Rewrite a page's file references to blob URLs and record any that are missing
async function preparePage(files, pagePath, query = "") {
  const missing = [];
  const html = await readFile(files.get(pagePath), "string");
  const doc = new DOMParser().parseFromString(html, "text/html");

  for (const el of doc.querySelectorAll("[src], [href], [poster]")) {
    for (const attr of ["src", "href", "poster"]) {
      const ref = el.getAttribute(attr);
      const path = resolvePath(pagePath, ref);
      if (!path) continue;

      // Keep the original path, since the blob URL hides the file's name and type
      el.setAttribute("data-original-" + attr, path);

      if (!files.has(path)) {
        missing.push({ ref, path, tag: el.tagName.toLowerCase() });
        continue;
      }

      // Leave links to other HTML pages alone; they're checked, not loaded
      if (el.tagName === "A" && /\.html?$/i.test(path)) continue;

      const isStylesheet = el.tagName === "LINK" && /stylesheet/i.test(el.getAttribute("rel") || "");
      el.setAttribute(attr, isStylesheet ? await getStyleUrl(files, path, missing) : await getBlobUrl(files, path));
    }
  }

  for (const style of doc.querySelectorAll("style")) {
    style.textContent = await replaceCssUrls(style.textContent, pagePath, files, missing);
  }
  for (const el of doc.querySelectorAll("[style]")) {
    el.setAttribute("style", await replaceCssUrls(el.getAttribute("style"), pagePath, files, missing));
  }

  const output = "<!doctype html>\n" + doc.documentElement.outerHTML;
  const url = URL.createObjectURL(new Blob([output], { type: "text/html" }));
  blobUrls.set("page:" + pagePath, url);

  return { url: url + query, missing };
}

// Get a blob URL for a stylesheet after rewriting the url() references inside it
async function getStyleUrl(files, cssPath, missing) {
  const key = "css:" + cssPath;
  if (blobUrls.has(key)) return blobUrls.get(key);

  const css = await replaceCssUrls(await readFile(files.get(cssPath), "string"), cssPath, files, missing);
  const url = URL.createObjectURL(new Blob([css], { type: "text/css" }));

  blobUrls.set(key, url);
  return url;
}

// Swap each url() in CSS for a blob URL, resolved from the file the CSS lives in
async function replaceCssUrls(css, fromPath, files, missing) {
  const pattern = /url\(\s*(['"]?)([^'")]+)\1\s*\)/g;
  let result = css;

  for (const [match, , ref] of css.matchAll(pattern)) {
    const path = resolvePath(fromPath, ref);
    if (!path) continue;

    if (!files.has(path)) {
      missing.push({ ref, path, tag: "css" });
      continue;
    }
    result = result.replace(match, "url(\"" + await getBlobUrl(files, path) + "\")");
  }
  return result;
}

//----------------------------------
//  Rendering
//----------------------------------

// Load a prepared page into a hidden iframe in the frames stage and wait for its scripts to settle
function loadFrame(url) {
  return new Promise((resolve, reject) => {
    const frame = document.createElement("iframe");
    frame.setAttribute("sandbox", "allow-scripts allow-same-origin");
    frame.tabIndex = -1;

    const timer = setTimeout(() => reject(new CourseError("The course took too long to load.")), 15000);

    frame.addEventListener("load", () => {
      clearTimeout(timer);
      setTimeout(() => resolve(frame), 300);
    }, { once: true });

    frame.src = url;
    document.getElementById("frames").appendChild(frame);
  });
}

//----------------------------------
//  Page Splitting
//----------------------------------

// Split a rendered course into pages: repeated containers, then repeated headings, then the whole page
function splitPages(doc) {
  const containers = findRepeatedContainers(doc);
  if (containers) {
    return {
      method: "containers",
      pages: containers.map((el, i) => ({ number: i + 1, title: headingText(el, i), elements: [el] }))
    };
  }

  for (const level of ["h1", "h2"]) {
    const headings = Array.from(doc.body.querySelectorAll(level));
    if (headings.length >= 2) {
      return {
        method: "headings",
        pages: headings.map((h, i) => ({ number: i + 1, title: h.textContent.trim(), elements: sectionFrom(h) }))
      };
    }
  }

  return { method: "whole", pages: [{ number: 1, title: doc.title || headingText(doc.body, 0), elements: [doc.body] }] };
}

// Find sibling elements that look alike, each hold a heading, and together hold most of the page's text
function findRepeatedContainers(doc) {
  const bodyText = textLength(doc.body) || 1;
  let best = null;

  for (const parent of [doc.body, ...doc.body.querySelectorAll("*")]) {
    const groups = new Map();

    for (const child of parent.children) {
      if (!child.querySelector("h1, h2, h3")) continue;
      const signature = child.tagName + "." + (child.classList[0] || "");
      if (!groups.has(signature)) groups.set(signature, []);
      groups.get(signature).push(child);
    }

    groups.forEach((group) => {
      if (group.length < 2) return;
      const covered = group.reduce((sum, el) => sum + textLength(el), 0);
      if (covered / bodyText >= 0.5 && (!best || covered > best.covered)) {
        best = { group, covered };
      }
    });
  }

  return best ? best.group : null;
}

// Collect a heading and the siblings after it, up to the next heading of the same level
function sectionFrom(heading) {
  const elements = [heading];
  let next = heading.nextElementSibling;

  while (next && next.tagName !== heading.tagName) {
    elements.push(next);
    next = next.nextElementSibling;
  }
  return elements;
}

// Use a container's first heading as its title, or a numbered fallback
function headingText(el, index) {
  const heading = el.querySelector("h1, h2, h3");
  return heading ? heading.textContent.trim() : "Page " + (index + 1);
}

// Count a block's text, leaving out code inside script, style, and template tags
function textLength(el) {
  let length = el.textContent.trim().length;
  el.querySelectorAll("script, style, noscript, template").forEach((s) => {
    length -= s.textContent.trim().length;
  });
  return length;
}

// Follow links from the launch page to find a course's HTML pages, in the order they're linked
async function followLinks(files, startPath) {
  const found = [startPath];

  for (let i = 0; i < found.length && found.length < 500; i++) {
    const html = await readFile(files.get(found[i]), "string");
    const doc = new DOMParser().parseFromString(html, "text/html");

    doc.querySelectorAll("a[href]").forEach((a) => {
      const path = resolvePath(found[i], a.getAttribute("href"));
      if (path && /\.html?$/i.test(path) && files.has(path) && !found.includes(path)) {
        found.push(path);
      }
    });
  }
  return found;
}

//----------------------------------
//  Loading Pages
//----------------------------------

// Load a course's pages: one per file for multi-file courses, otherwise split the single launch page
export async function loadPages(course) {
  const missing = [];

  if (course.pageFiles.length >= 2) {
    const pages = [];
    for (const [i, path] of course.pageFiles.entries()) {
      const prepared = await preparePage(course.files, path, i === 0 ? course.launchQuery : "");
      const frame = await loadFrame(prepared.url);
      const doc = frame.contentDocument;
      missing.push(...prepared.missing.map((m) => ({ ...m, page: i + 1 })));
      pages.push({ number: i + 1, title: doc.title || headingText(doc.body, i), path, frame, elements: [doc.body] });
    }
    return { method: "files", pages, missing };
  }

  const prepared = await preparePage(course.files, course.launchPath, course.launchQuery);
  const frame = await loadFrame(prepared.url);
  const split = splitPages(frame.contentDocument);
  missing.push(...prepared.missing);

  return {
    method: split.method,
    pages: split.pages.map((p) => ({ ...p, path: course.launchPath, frame })),
    missing
  };
}