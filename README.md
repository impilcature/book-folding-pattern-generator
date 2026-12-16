# Book Folding Pattern Generator

This fork adds a paper-first [Measure, Mark and Fold workspace](./mmf.html) alongside Lucy Linder's original generator. Keep the [Apache 2.0 license and Commons Clause](./LICENSE) together. Keep personal images outside the repository.

## Print a no-cut pattern

1. Open /mmf.html and choose a high-contrast PNG, JPG or SVG. Processing stays in your browser.
2. Measure the book. The defaults are examples. Two numbered sides make one leaf. With 400 sides and ten reserved leaves at each end, 180 leaves remain.
3. Advanced MMF spreads separated strokes over consecutive leaves. Check both preview modes and any warnings. After changing settings, select Generate pattern. Neither preview predicts the folded shape.
4. Download the actual-size PDF. Print one sheet at **100% / Actual Size**. Measure **both 50 mm rulers** and trial-fold several spare leaves before continuing. The measurement table and SVG serve different purposes.
5. Align TOP to the top of the page and its odd-numbered line to the outer edge. Mark the endpoints, fold both corners, check the box and advance two page numbers. Leave SKIP leaves unfolded.

The template switches to compact headers and footers automatically for taller books. US Letter fits up to 25.0 cm in 1 mm increments. Use the paper size selected in the app and confirm both rulers before folding.

## 0.4.1 print check

A 23 cm book fits on US Letter using the compact layout. On a Brother HL-L2385DW, both calibration rulers measured 50 mm and the top and bottom guides lined up with the book. The finished folds still need a trial.

## Verify and package MMF 0.4.1

Use Node 24 and installed Chrome. Run `npm ci`, `npm run fmt-check`, `node --test tests/*.test.mjs`, `npm run build` and `node tests/browser.mjs`. With PyMuPDF and NumPy installed, run `python tests/check_pdf.py` to compare the browser PDF with its CSV and render every sheet under .artifacts. Run `python tests/check_pdf.py compact` for the 23 cm Letter fixture. Only synthetic samples belong in tests.

For a local Docker engine on the development host, build from a clean checkout. Use a unique tag per candidate and match it in compose.test.yaml.

```sh
docker build --pull --build-arg REVISION="$(git rev-parse HEAD)" -t bookfold-local:mmf-0.4.1-rc1 .
docker compose -f compose.test.yaml config
```

Compose binds to localhost by default. For LAN access, set `BOOKFOLD_BIND_IP` to the host’s LAN address. In Portainer, select the local image and leave pulling disabled. Check `/` and `/mmf.html` on port 8848. Keep the previous image tag for rollback.

## Original generator

![Preview](./public/preview.png)

Transform a (black/white) image into a book folding pattern. Get information about the number of lines, segments, and pages needed for your project.
Easily export it to PNG with helper lines, horizontal stretching, and padding.

I won't list all the features here, just try it out!

---

## Development

To run the project locally:

1.  Install dependencies: `npm install`
2.  Start the development server: `npm run dev`
    The application will be available at `http://localhost:5173` (or another port if 5173 is in use).

To build the project for deployment as a static application, use `npm run build` instead.
The build artifacts will be generated in the `dist/` directory. These files can be served by any static file server.
