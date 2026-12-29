# MultiDiff

Compare up to 10 text files side by side: https://iliketocode2.github.io/MultiDiff/

Drop files on the page, pick them with **Add files**, or use **Paste text**. The first file is the baseline and stays pinned on the left. Every other file is compared with it, and **Make baseline** switches to a different one.

- Green: a line the baseline doesn't have
- Red: a baseline line missing from this file
- Yellow: a changed line, with the words that differ marked

Files are read in your browser and never uploaded. Refreshing the page clears them.

## Development

There is no build step. Open `index.html` in a browser to run it, and run the tests with `node --test`.
