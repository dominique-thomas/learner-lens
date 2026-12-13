# Learner Lens

Learner Lens is a browser-based review tool for online courses. Upload an HTML file or a SCORM package to see the estimated mental effort of each page, patterns across pages, and notes on learning design, accessibility, and technical details.

## Features

* Reviews single HTML files and SCORM .zip packages
* Rates each page's effort level, adjusted for beginner, intermediate, or advanced learners
* Finds patterns across pages, such as runs of high-effort pages or stretches without an activity
* Notes on learning design, accessibility, captions, and file issues, shown on a live preview of each page
* Printable report with every note
* Runs entirely in the browser, with nothing uploaded or saved

## Purpose

Learner Lens can help course developers spot possible learning challenges, accessibility issues, and technical problems before a course is published. Learning design notes are based on Richard Mayer's principles of multimedia learning, technical notes follow common accessibility and captioning guidelines such as WCAG, and SCORM notes check the package against ADL's packaging requirements.

## Technologies Used

* HTML, CSS, JavaScript
* [JSZip](https://stuk.github.io/jszip/) for reading .zip packages
* [IBM Plex Sans](https://github.com/IBM/plex), self-hosted under the SIL Open Font License

## Author

Created by Dominique Thomas
[github.com/dominique-thomas](https://github.com/dominique-thomas)

## License

Copyright (c) 2026 dominique-thomas

This project is shared publicly for demonstration and educational purposes only. Reuse, redistribution, or republishing of any source code or assets is not permitted without explicit permission from the author.

JSZip and IBM Plex Sans are included under their own licenses (MIT and SIL Open Font License).
