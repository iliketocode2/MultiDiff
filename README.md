# MultiDiff

Compare up to 10 text files side by side: https://iliketocode2.github.io/MultiDiff/

Drop files on the page, pick them with **Add files**, or use **Paste text**. The first file is the baseline and stays pinned on the left. Every other file is compared with it, and **Make baseline** switches to a different one.

**Edit** opens a file's name and text. The text is already selected, so you can paste a new version straight over it. This only changes the copy on the page, not the file on your computer.

- Green: a line the baseline doesn't have
- Red: a baseline line missing from this file
- Yellow: a changed line, with the words that differ marked

**Export** saves the comparison as an HTML file you can open later without this site. It keeps the view you have on screen, including the two checkboxes, and it contains the text of your files.

Files are read in your browser and never uploaded. Refreshing the page clears them.

## Development

There is no build step. Open `index.html` in a browser to run it, and run the tests with `node --test`.
