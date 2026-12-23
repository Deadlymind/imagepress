export interface Question {
  q: string;
  a: string;
}

/** The questions in groups. The texts are also written into the page as structured data. */
export const faq: { id: string; title: string; questions: Question[] }[] = [
  {
    id: "weight",
    title: "Weight and quality",
    questions: [
      {
        q: "How does “Keep the look” find the smallest file?",
        a: "It presses each image several times and compares every result with the original. The comparison is structural similarity (SSIM), at about the size you see on a screen. Large pictures are compared close up as well, and words and sharp edges pixel by pixel. The worst spots of the picture count extra, and colours are checked too. The lowest quality that still reaches the wanted similarity wins. You choose how strict it is, and the score stands next to every image.",
      },
      {
        q: "What does the similarity score mean?",
        a: "100 is a perfect copy. From about 98.8 most people see no difference side by side, and that is where the normal setting stops. The strict setting asks for 99.3 and the loose one for 97.5. It is a measurement, not an opinion, so open the comparison when a picture matters to you.",
      },
      {
        q: "How does “Hit a size” work?",
        a: "Enter a size in kilobytes and ImagePress encodes each image several times, searching for the highest quality that still lands under your target. If the lowest acceptable quality is still too big, it can shrink the dimensions step by step until the file fits. You can switch that off; images that cannot reach the target are then marked \"Over target\". An image that is under the target already stays as it is.",
      },
      {
        q: "How does PNG compression work?",
        a: "PNG is a lossless format, so the big savings come from reducing the number of colours to a palette of up to 256, the same technique dedicated PNG optimisers use. The quality slider controls the palette size. Turn off \"Reduce PNG colours\", or set quality to 100, to keep every pixel. The file is then only packed more tightly.",
      },
      {
        q: "Can an image come out heavier than before?",
        a: "Not when only its weight was meant to change. If pressing an image in the same format and size would make it heavier, ImagePress hands back the picture as it was and marks it \"Already optimised\". Another format, a larger size or a set of widths can add weight. ImagePress then says so in red beside the image and above the download button, and the opened image tells you why.",
      },
    ],
  },
  {
    id: "formats",
    title: "Formats and sizes",
    questions: [
      {
        q: "Which image formats can I open and save?",
        a: "You can open JPEG, PNG, WebP, AVIF, GIF, BMP and SVG files. An SVG is turned into pixels. You can save as JPEG, PNG or WebP, and as AVIF in browsers that can encode it. ImagePress checks what your browser supports and only offers the formats it can really write.",
      },
      {
        q: "What happens to animations?",
        a: "They go on moving when you choose WebP or “Best for each image”: every frame is pressed on its own, and the file usually gets much lighter. With “Original”, a GIF or PNG that moves stays as it is, because browsers cannot write moving ones. Only a new size makes it a WebP. JPEG and PNG as the new format hold a single picture, so only the first frame is kept. Some browsers cannot take an animation apart. There it stays as it is, or keeps only its first frame when it gets a new size. ImagePress always tells you when an animation stands still.",
      },
      {
        q: "Which format should I choose?",
        a: "If you are not sure, choose “Best for each image”. ImagePress then presses every image in each format your browser can write and keeps the lightest file, or the one that looks best when you asked for a size. Choose JPEG when a picture has to open everywhere, and PNG when every pixel has to stay.",
      },
      {
        q: "What happens when I choose “Original” as the output format?",
        a: "ImagePress keeps the original format when the browser can save it. JPEG and PNG files stay in their own format. If the browser cannot encode WebP or AVIF, it tries PNG and keeps the original when converting would make the file larger. BMP, SVG and still GIF files are saved as PNG to preserve transparency and sharp edges.",
      },
      {
        q: "What happens to transparent images saved as JPEG?",
        a: "JPEG cannot store transparency, so see-through areas are filled with the background colour you choose (white by default). PNG, WebP and AVIF output keeps transparency.",
      },
      {
        q: "Do the strong colours of a phone photo survive?",
        a: "Yes, in browsers that can draw them. Newer phones take photos with colours beyond the usual range (Display P3). ImagePress presses such a photo with its wide colours and writes the matching colour profile into the new file. Other browsers bring the colours into the usual range.",
      },
      {
        q: "What do the fit modes mean when I set an exact size?",
        a: "Cover fills the whole size and crops whatever does not fit, which is ideal for thumbnails and social posts. Contain fits the whole image inside the size and pads the rest. Stretch forces the exact size and ignores the aspect ratio.",
      },
      {
        q: "What do I get when I ask for several widths?",
        a: "Every image is saved once per width, never wider than it was, plus a JPEG or PNG for old browsers if you want one. The ZIP also holds a file with the finished picture tags, so a web page can let each screen load the width it needs. With “Keep the look” every width gets the quality it needs, because damage shows sooner in a small picture.",
      },
    ],
  },
  {
    id: "privacy",
    title: "Privacy",
    questions: [
      {
        q: "Are my images uploaded to a server?",
        a: "No. Images are decoded, resized and encoded by your own browser, in background threads on your device. Nothing is sent to a server, stored in a database or shared with anyone. Once the page has loaded you can go offline and keep working.",
      },
      {
        q: "Does ImagePress remove EXIF data and location information?",
        a: "Yes, always: camera, date, place, author, comments, hidden previews and editing history. ImagePress reads the finished file once more and tells you what is gone. A picture that is handed back as it was is cleaned too, without touching a pixel. Only the colour profile and the note that says which way is up may stay, because the picture needs them.",
      },
      {
        q: "Is my work saved when I close the tab?",
        a: "Yes, on this device only. The current batch comes back on your next visit, up to 250 MB of images, together with your settings and recipes. You can switch that off under Behaviour, and clear everything on the privacy page.",
      },
    ],
  },
  {
    id: "use",
    title: "Using it",
    questions: [
      {
        q: "Is ImagePress really free?",
        a: "Yes. ImagePress is free to use with no account, no watermark, no daily limit and no cap on the number of images. There are no paid tiers and no ads.",
      },
      {
        q: "How many images can I process at once?",
        a: "There is no fixed limit. Images are processed a few at a time in background threads so the page stays responsive, and each file can be up to 100 MB. The practical limit is your device's memory: hundreds of ordinary photos are fine, while many very large images may need to be done in smaller batches.",
      },
      {
        q: "Can I press a whole folder?",
        a: "Yes. Drop the folder on the page, or choose it with the folder button. ImagePress takes every image in it, subfolders included, and leaves everything else alone. The files in your folder are not changed.",
      },
      {
        q: "Can one image have its own quality?",
        a: "Yes. Open an image to compare it with the original, and set a quality for it alone. The rest of the batch keeps the common setting, and undo works for this too.",
      },
    ],
  },
];
