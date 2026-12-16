# Book Folding Pattern Generator

Forked from [Book Folding Pattern Generator](https://github.com/derlin/book-folding-pattern-generator) by Lucy Linder ([@derlin](https://github.com/derlin)).

This fork adds printable, no-cut Measure, Mark and Fold (MMF) templates and support for self-hosting with Docker and Portainer. Both generators process images in your browser. Once you print the template, you can fold the book without a device.

| Open                                  | Use it to                                                                                           |
| ------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Original generator at `/`             | Adjust spacing, thickness, stretching and padding, check segment and page counts, and export a PNG. |
| Measure, Mark and Fold at `/mmf.html` | Fit a design to a specific book, preview the folds and print a full-size guide for each leaf.       |

Already running the app? [Set up your book](#set-up-your-book) or [print a template](#print-and-fold).

## Run with Docker Compose

From the repository root, build the image on the Docker host that will run it. The [Compose file](./compose.test.yaml) uses a local image with `pull_policy: never`.

```sh
docker build --pull --build-arg REVISION="$(git rev-parse HEAD)" -t bookfold-local:mmf-0.4.1-rc1 .
docker compose -f compose.test.yaml config
docker compose -f compose.test.yaml up -d
docker compose -f compose.test.yaml ps
```

Open [the generator](http://127.0.0.1:8848/) or [MMF](http://127.0.0.1:8848/mmf.html) on the Docker host. For access from another computer, set `BOOKFOLD_BIND_IP` to the Docker host's LAN address in a local `.env` file before starting Compose. Use that address in place of `127.0.0.1` in the links above.

## Deploy with Portainer

1. Select the target Docker environment. If you already built the image there, skip to step 3.
2. From a committed checkout, run `git archive --format=tar -o bookfold.tar HEAD`. Under **Images > Build a new image**, enter `bookfold-local:mmf-0.4.1-rc1`, select **Upload**, and choose the TAR file. The Dockerfile is at the archive root. Build the image and confirm the tag in the output.
3. Under **Stacks**, create a stack or open the existing stack's **Editor**. Paste [compose.test.yaml](./compose.test.yaml). For LAN access, add `BOOKFOLD_BIND_IP` under environment variables and enter the Docker host's LAN address.
4. Deploy or update the stack with image re-pulling disabled. Check that `bookfold-mmf` becomes healthy. Open both pages on port 8848 and generate a pattern with the [sample silhouette](./tests/sample-silhouette.png).

For updates, build with a new tag and change the stack's `image` entry to match. Keep the previous image on the host. To roll back, restore its tag in the stack and redeploy.

### What runs in the container

The [Dockerfile](./Dockerfile) uses Node 24 Alpine to install locked dependencies, run tests and build both pages. Nginx Alpine serves the static files and license. The build sets file permissions and checks asset checksums and Nginx configuration. No database, persistent volume or Node server is required.

The health check requests both pages every 30 seconds. Vite gives updated scripts new filenames, and [Nginx](./nginx.conf) sends `Cache-Control: no-store` to prevent stale assets. If an update looks unchanged, compare the running image tag and MMF footer version.

![Original generator preview](./public/preview.png)

## Set up your book

1. Open **Measure, Mark and Fold**. Choose a high-contrast PNG, JPG or SVG. Adjust the threshold if strokes disappear. Use invert for a light design on a dark background.
2. Enter the number of numbered sides and the first odd page number. Count two sides per physical leaf. An unpaired final side is excluded.
3. Enter the page height and width in centimeters. Reserve whole leaves at the front and back. Set the top and bottom margins in centimeters.
4. Choose a folding method and select **Generate pattern** after changing settings. Review the warnings before exporting.

For example, 816 numbered sides give you 408 leaves. Reserving 10 at each end leaves 388 available. With a first odd page of 5, the first available page is 25. A 23 cm page with 1 cm above the design and 1.5 cm below it gives you 20.5 cm of design height.

### Choose a folding method

| Method           | How it handles gaps within a vertical slice                                                                                                                                                            |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Advanced MMF     | Assigns each separate stroke to a consecutive leaf. It reduces the number of slices until the pattern fits, then splits spare leaves between the ends. Check the actual starting page on the template. |
| Reject (strict)  | Flags slices with multiple strokes and blocks export until the pattern can be made with one pair of marks per folded leaf.                                                                             |
| Outer silhouette | Uses the outermost marks and fills the gaps. This can close loops in lettering.                                                                                                                        |

**Combined image slices** shows the design with separate strokes overlaid. **Actual leaf sequence** shows the order you'll fold. Neither view predicts the finished 3D shape.

Fine details can disappear when the number of slices drops. Advanced MMF may enlarge thin strokes to 1 mm. If a corner fold is longer than the page width, it may reach the spine. Trial-fold those leaves and any blank separators before committing to the book.

## Print and fold

Use **Download actual-size folding template (PDF)** for the alignment guides. The CSV and printable measurement table list marks in centimeters from the top. The SVG shows the leaf sequence at the selected graphic width. Changing that width affects only the SVG.

1. Choose US Letter, A4 or US Legal. Select 8, 10 or 12 mm between guides. Wider spacing puts fewer guides on each sheet.
2. Check the sheet count. Taller books automatically use compact headers and footers. Letter accommodates pages up to 25.0 cm. If the PDF button is disabled, check the message above it. Regenerate after edits, resolve unsupported detail or select a taller paper size as indicated.
3. Print one sheet on the selected paper at **Actual Size / 100%** with scaling off. Measure both 50 mm rulers and check the TOP and BOTTOM lines against the page edges. Stop if either measurement is off.
4. Align TOP with the top of the book page. Line up the guide for the printed odd page number with the outer edge. Mark both ends of the solid segment and fold the upper and lower corners to the marks.
5. Check the box and move to the next odd page. For **SKIP**, leave the leaf unfolded and advance.

## Development and testing

Use Node 24. Run `npm ci` and `npm run dev` for local development. The production build writes both pages to `dist/`.

```sh
npm run fmt-check
npm test
npm run build
npm run test:browser
```

The browser test uses installed Chrome and saves synthetic downloads under `.artifacts/`. With PyMuPDF and NumPy installed, run these checks to render each sheet and compare the PDF guides, marks and page numbers with the CSV.

```sh
python tests/check_pdf.py
python tests/check_pdf.py compact
```

### 0.4.1 print check

A 23 cm template printed on US Letter with a Brother HL-L2385DW. Both calibration rulers measured 50 mm, and the top and bottom guides lined up with the book. The finished folds still need a trial.

## License

This fork retains the [Apache 2.0 license with the Commons Clause condition](./LICENSE). Keep both notices with the software.
