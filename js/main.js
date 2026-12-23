/*
  Project: Learner Lens
  Description: App state, upload flow, page preview, popups, and wiring between the reader, checks, and views
  Author: Dominique Thomas (github.com/dominique-thomas)
  Usage: Publicly accessible for demonstration and educational reference. Viewing is permitted; reuse, modification, or redistribution requires prior written permission.
*/

import { readCourse, loadPages, clearBlobUrls, CourseError } from "./reader.js";
import { measureCourse, buildReview, isolatePage } from "./checks.js";
import { renderNav, renderStart, renderSetup, renderOverview, renderPage, renderModal, renderReport, progressText } from "./views.js";

//----------------------------------
//  Global Variables
//----------------------------------

const app = document.getElementById("app");
const stage = document.getElementById("frames");

// The size every course page is loaded and measured at
const frameWidth = 1280;
const frameHeight = 800;

// Overview settings that go back to their defaults for each new review
const overviewDefaults = {
  filter: [],
  showWithout: false,
  showCount: 10,
  filterOpen: false,
  openPackage: null,
  openPattern: null
};

const state = {
  view: "start",
  error: null,
  course: null,
  loaded: null,
  measured: null,
  review: null,
  fileName: "",
  courseName: "",
  nameEdited: false,
  experience: "beginner",
  found: 0,
  done: 0,
  ready: false,
  currentPage: 1,
  openNote: 0,
  modal: null,
  modalOpener: null,
  ...overviewDefaults
};

// Each upload gets a new run number, so results from an abandoned upload are ignored
let runId = 0;

// Undoes the preview's page isolation when the preview closes
let previewRestore = null;

//----------------------------------
//  Rendering
//----------------------------------

// Redraw the app for the current view and popup, then show or hide the page preview
function render() {
  const hasCourse = state.view === "overview" || state.view === "page";
  let content = "";

  if (state.view === "start") content = renderStart(state.error);
  if (state.view === "setup") content = renderSetup(state);
  if (state.view === "overview") content = renderOverview(state);
  if (state.view === "page") content = renderPage(state);

  app.innerHTML = renderNav(hasCourse) + content + (state.modal ? renderModal(state.modal) : "");
  document.body.classList.toggle("has-modal", !!state.modal);

  if (state.view === "page") showPreview();
  else hidePreview();
}

// Put keyboard focus back on an element after a redraw replaced it
function refocus(selector) {
  const el = document.querySelector(selector);
  if (el) el.focus();
}

// Update only the progress bar and text, so typing in the name field isn't interrupted
function updateProgress() {
  const percent = state.found ? Math.round((state.done / state.found) * 100) : 0;
  const text = document.getElementById("progress-text");
  const bar = document.getElementById("progress-bar");
  const progress = document.getElementById("progress");
  const review = document.getElementById("review-btn");

  if (text) text.textContent = progressText(state.found, state.done, state.ready);
  if (bar) bar.style.width = percent + "%";
  if (progress) progress.setAttribute("aria-valuenow", String(percent));
  if (review) review.disabled = !state.ready;
}

// Update the course name heading's hidden text as the name is typed, so screen readers hear the current name
function updateCourseHeading() {
  const heading = document.getElementById("course-title-text");
  if (heading) heading.textContent = state.courseName;
}

// Show our own plain-language messages as they are, and a general message for anything unexpected
function friendlyError(err) {
  if (err instanceof CourseError) return err.message;
  return "Something went wrong while reading this course. Try exporting or zipping it again. If it keeps happening, the course may use a format Learner Lens can't read yet.";
}

//----------------------------------
//  Popups
//----------------------------------

// Open a popup and remember which button opened it, so focus can go back there
function openModal(name, openerSelector) {
  state.modal = name;
  state.modalOpener = openerSelector;
  state.filterOpen = false;
  render();
  refocus("#modal-title");
}

// Close the open popup and return focus to the button that opened it
function closeModal() {
  const opener = state.modalOpener;
  state.modal = null;
  state.modalOpener = null;
  render();
  if (opener) refocus(opener);
}

// Keep Tab and Shift+Tab inside the open popup
function trapFocus(e) {
  const dialog = document.querySelector(".modal__dialog");
  if (!dialog) return;

  const focusable = Array.from(dialog.querySelectorAll("button, a[href]"));
  const first = focusable[0];
  const last = focusable[focusable.length - 1];

  if (e.shiftKey && (document.activeElement === first || !dialog.contains(document.activeElement))) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && document.activeElement === last) {
    e.preventDefault();
    first.focus();
  }
}

//----------------------------------
//  Print Report
//----------------------------------

// Build the print-only report right before printing, so Ctrl+P and the Print report button both use it
function buildPrintReport() {
  if (!state.review) return;
  const report = document.createElement("div");
  report.id = "report";
  report.className = "report";
  report.innerHTML = renderReport(state);
  document.body.appendChild(report);
}

// Remove the report after printing, so nothing about the course is left on the page
function removePrintReport() {
  const report = document.getElementById("report");
  if (report) report.remove();
}

//----------------------------------
//  Page Preview
//----------------------------------

// Find the on-screen box for a target, using a closed reveal or a visible parent when the target itself is hidden
function visibleBox(el) {
  const closed = el.closest("details:not([open])");
  const summary = closed ? closed.querySelector("summary") : null;
  let node = closed && !(summary && summary.contains(el)) ? closed : el;

  for (; node; node = node.parentElement) {
    const rect = node.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) return rect;
  }
  return null;
}

// Send the course frames back off screen and undo the page isolation
function hidePreview() {
  if (previewRestore) previewRestore();
  previewRestore = null;
  stage.classList.remove("is-previewing");
  stage.removeAttribute("style");
}

// Place the current page's frame inside the preview box, scroll it to the open note, and outline that note's element
function showPreview() {
  const box = document.getElementById("preview");
  const layer = document.getElementById("preview-layer");
  if (!box || !layer) return;

  hidePreview();
  const page = state.loaded.pages[state.currentPage - 1];
  previewRestore = isolatePage(state.loaded.pages, page);

  const doc = page.frame.contentDocument;
  if (!doc.getElementById("ll-preview-style")) {
    const style = doc.createElement("style");
    style.id = "ll-preview-style";
    style.textContent = "html { scrollbar-width: none; } ::-webkit-scrollbar { display: none; }";
    doc.head.appendChild(style);
  }

  const rect = box.getBoundingClientRect();
  const scale = box.clientWidth / frameWidth;
  stage.classList.add("is-previewing");
  stage.style.left = rect.left + box.clientLeft + window.scrollX + "px";
  stage.style.top = rect.top + box.clientTop + window.scrollY + "px";
  stage.style.transform = "scale(" + scale + ")";
  stage.querySelectorAll("iframe").forEach((f) => f.classList.toggle("is-current", f === page.frame));

  const win = page.frame.contentWindow;
  const notes = state.review.notes.filter((n) => n.page === state.currentPage);
  const open = notes[state.openNote];

  // Stay at the top of the page, and only scroll when the open note's element is below what fits
  win.scrollTo(0, 0);
  const atTop = open && open.target ? visibleBox(open.target) : null;
  if (atTop && atTop.bottom > frameHeight - 20) {
    win.scrollTo(0, Math.max(0, atTop.top - 60));
  }

  const r = open && open.target ? visibleBox(open.target) : null;
  if (!r) {
    layer.innerHTML = "";
    return;
  }

  // Keep the outline inside the preview so it never looks cut off
  const pad = 4;
  const edge = 3;
  const width = box.clientWidth;
  const height = box.clientHeight;
  const left = Math.max(edge, r.left * scale - pad);
  const top = Math.max(edge, r.top * scale - pad);
  const right = Math.min(width - edge, r.right * scale + pad);
  const bottom = Math.min(height - edge, r.bottom * scale + pad);

  // Put the number to the left of the outline, then above it, and inside it only when there's no room outside
  const tag = 24;
  const gap = 6;
  let tagLeft;
  let tagTop;
  if (left - tag - gap >= edge) {
    tagLeft = left - tag - gap;
    tagTop = top;
  } else if (top - tag - gap >= edge) {
    tagLeft = left;
    tagTop = top - tag - gap;
  } else {
    tagLeft = left + gap + 2;
    tagTop = top + gap + 2;
  }

  layer.innerHTML = `
    <div class="marker-box" style="left: ${left}px; top: ${top}px; width: ${right - left}px; height: ${bottom - top}px;"></div>
    <span class="marker-tag" style="left: ${tagLeft}px; top: ${tagTop}px;" aria-hidden="true">${state.openNote + 1}</span>`;
}

//----------------------------------
//  Review
//----------------------------------

// Build the review for the current learner experience
function buildCurrentReview() {
  state.review = buildReview(state.measured, state.experience, {
    missing: state.loaded.missing,
    course: state.course
  });
}

// Show the overview for the analyzed course
function showOverview() {
  buildCurrentReview();
  state.view = "overview";
  render();
  window.scrollTo(0, 0);
}

//----------------------------------
//  Upload Flow
//----------------------------------

// Turn a file name like "houseplant-care_basics.zip" into "Houseplant care basics"
function cleanFileName(name) {
  const base = name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").trim();
  return base ? base.charAt(0).toUpperCase() + base.slice(1) : "Untitled course";
}

// Remove the hidden course frames and reset everything for a new review, including learner experience back to Beginner
function resetCourse() {
  runId++;
  hidePreview();
  if (state.loaded) state.loaded.pages.forEach((p) => p.frame.remove());
  clearBlobUrls();
  Object.assign(state, {
    course: null, loaded: null, measured: null, review: null, fileName: "", courseName: "",
    nameEdited: false, experience: "beginner", found: 0, done: 0, ready: false, currentPage: 1, openNote: 0,
    modal: null, modalOpener: null,
    ...overviewDefaults, filter: []
  });
}

// Go back to the start screen with nothing loaded
function startOver() {
  resetCourse();
  state.view = "start";
  state.error = null;
  render();
  window.scrollTo(0, 0);
}

// Read the chosen file, then show the setup screen while the course is analyzed
async function handleFile(file) {
  if (!file) return;
  resetCourse();
  state.error = null;

  try {
    state.course = await readCourse(file);
  } catch (err) {
    console.error(err);
    state.error = friendlyError(err);
    render();
    return;
  }

  state.fileName = file.name;
  state.courseName = (state.course.manifest && state.course.manifest.title) || cleanFileName(file.name);
  state.view = "setup";
  render();
  analyze();
}

// Load and measure every page, updating the progress bar as each page finishes
async function analyze() {
  const run = runId;

  try {
    state.loaded = await loadPages(state.course);
    if (run !== runId) return;
    state.found = state.loaded.pages.length;
    updateProgress();

    const hasManifestTitle = state.course.manifest && state.course.manifest.title;
    const pageTitle = state.loaded.pages[0].frame.contentDocument.title.trim();
    if (!state.nameEdited && !hasManifestTitle && pageTitle) {
      state.courseName = pageTitle;
      const field = document.getElementById("course-name");
      if (field) field.value = pageTitle;
    }

    state.measured = await measureCourse(state.loaded.pages, (done) => {
      if (run !== runId) return;
      state.done = done;
      updateProgress();
    });
    if (run !== runId) return;

    state.ready = true;
    updateProgress();
  } catch (err) {
    if (run !== runId) return;
    console.error(err);
    resetCourse();
    state.view = "start";
    state.error = friendlyError(err);
    render();
  }
}

//----------------------------------
//  Overview Actions
//----------------------------------

// Handle the overview's accordions, filter, and Show more button
function handleOverviewAction(action, key) {
  if (action === "toggle-package") {
    state.openPackage = state.openPackage === Number(key) ? null : Number(key);
    render();
    refocus(`[data-action="toggle-package"][data-key="${key}"]`);
  }

  if (action === "toggle-pattern") {
    state.openPattern = state.openPattern === Number(key) ? null : Number(key);
    render();
    refocus(`[data-action="toggle-pattern"][data-key="${key}"]`);
  }

  if (action === "toggle-filter") {
    state.filterOpen = !state.filterOpen;
    render();
    refocus(state.filterOpen ? ".filter__panel .chip" : ".filter__btn");
  }

  if (action === "filter-topic") {
    state.filter = state.filter.includes(key) ? state.filter.filter((t) => t !== key) : [...state.filter, key];
    state.showCount = 10;
    render();
    refocus(`[data-action="filter-topic"][data-key="${key}"]`);
  }

  if (action === "remove-topic") {
    state.filter = state.filter.filter((t) => t !== key);
    render();
    refocus(".filter__btn");
  }

  if (action === "clear-filter") {
    state.filter = [];
    render();
    refocus(".filter__panel .chip");
  }

  if (action === "show-more") {
    const firstNew = state.showCount;
    state.showCount += 10;
    render();
    const rows = document.querySelectorAll(".page-row");
    if (rows[firstNew]) rows[firstNew].focus();
  }
}

//----------------------------------
//  Page View Actions
//----------------------------------

// Show one page's notes, with its first note open, and move focus to the page title
function showPage(number) {
  state.currentPage = number;
  state.openNote = 0;
  state.view = "page";
  window.scrollTo(0, 0);
  render();
  refocus("#page-title");
}

// Handle the page view's pager, notes, and All pages button
function handlePageAction(action, key) {
  if (action === "open-page") showPage(Number(key));
  if ((action === "prev-page" || action === "next-page") && key) showPage(Number(key));

  if (action === "toggle-note") {
    state.openNote = state.openNote === Number(key) ? null : Number(key);
    render();
    refocus(`.page-note__toggle[data-key="${key}"]`);
  }

  if (action === "all-pages") {
    const from = state.currentPage;
    state.view = "overview";
    render();
    refocus(`[data-action="open-page"][data-key="${from}"]`);
  }
}

//----------------------------------
//  Event Listeners
//----------------------------------

// Handle every button in the app from one listener, using each button's data-action
app.addEventListener("click", (e) => {
  if (e.target.classList.contains("modal")) {
    closeModal();
    return;
  }

  if (state.filterOpen && !e.target.closest(".filter")) {
    state.filterOpen = false;
    render();
  }

  const button = e.target.closest("[data-action]");
  if (!button) return;

  const action = button.dataset.action;
  const hasCourse = state.view === "overview" || state.view === "page";

  if (action === "choose-file") document.getElementById("file-input").click();
  if (action === "review") showOverview();
  if (action === "info") button.focus();

  if (action === "about") openModal("about", "[data-action='about']");
  if (action === "resources") openModal("resources", "[data-action='resources']");
  if (action === "close-modal") closeModal();
  if (action === "print") window.print();
  if (action === "new-review") openModal("new-review", "[data-action='new-review']");
  if (action === "confirm-new-review") {
    startOver();
    refocus("[data-action='choose-file']");
  }
  if (action === "home") {
    if (hasCourse) openModal("new-review", ".wordmark");
    else startOver();
  }

  handleOverviewAction(action, button.dataset.key);
  handlePageAction(action, button.dataset.key);
});

// Read a picked file, and react to learner experience and filter changes
app.addEventListener("change", (e) => {
  if (e.target.id === "file-input") handleFile(e.target.files[0]);

  if (e.target.name === "experience") {
    state.experience = e.target.value;
    if (state.view === "overview") {
      buildCurrentReview();
      render();
      refocus("input[name='experience'][value='" + state.experience + "']");
    }
  }

  if (e.target.id === "show-without") {
    state.showWithout = e.target.checked;
    render();
    refocus("#show-without");
  }

  if (e.target.id === "course-title" && !e.target.value.trim()) {
    state.courseName = cleanFileName(state.fileName);
    e.target.value = state.courseName;
    updateCourseHeading();
  }

  if (e.target.id === "skip-empty") {
    state.showWithout = !e.target.checked;
    state.showCount = 10;
    render();
    refocus("#skip-empty");
  }
});

// Keep the course name as it's typed, on either the setup screen or the overview
app.addEventListener("input", (e) => {
  if (e.target.id === "course-name" || e.target.id === "course-title") {
    state.courseName = e.target.value;
    state.nameEdited = true;
    updateCourseHeading();
  }
});

// Esc closes the open popup or the filter, and Tab stays inside an open popup
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && state.modal) {
    closeModal();
    return;
  }
  if (e.key === "Escape" && state.filterOpen) {
    state.filterOpen = false;
    render();
    refocus(".filter__btn");
  }
  if (e.key === "Tab" && state.modal) trapFocus(e);
});

// Keep the preview lined up with its box when the window changes size
window.addEventListener("resize", () => {
  if (state.view === "page") showPreview();
});

// Highlight the drop zone while a file is dragged over it
app.addEventListener("dragover", (e) => {
  const zone = e.target.closest("#drop-zone");
  if (!zone) return;
  e.preventDefault();
  zone.classList.add("is-dragging");
});

// Remove the highlight when the file leaves the drop zone
app.addEventListener("dragleave", (e) => {
  const zone = e.target.closest("#drop-zone");
  if (zone && !zone.contains(e.relatedTarget)) zone.classList.remove("is-dragging");
});

// Read a file dropped on the drop zone
app.addEventListener("drop", (e) => {
  const zone = e.target.closest("#drop-zone");
  if (!zone) return;
  e.preventDefault();
  zone.classList.remove("is-dragging");
  handleFile(e.dataTransfer.files[0]);
});

// Build the report when printing starts, and remove it when printing ends
window.addEventListener("beforeprint", buildPrintReport);
window.addEventListener("afterprint", removePrintReport);

//----------------------------------
//  Initialization
//----------------------------------

render();