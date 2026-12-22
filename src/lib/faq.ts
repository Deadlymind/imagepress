export const faqs: { q: string; a: string }[] = [
  {
    q: "Is ImagePress really free?",
    a: "Yes. ImagePress is free to use with no account, no watermark, no daily limit and no cap on the number of images. There are no paid tiers and no ads.",
  },
  {
    q: "Are my images uploaded to a server?",
    a: "No. Images are decoded, resized and encoded by your own browser, in background threads on your device. Nothing is sent to a server, stored in a database or shared with anyone. Once the page has loaded you can go offline and keep working.",
  },
  {
    q: "Which image formats can I open and save?",
    a: "You can open JPEG, PNG, WebP, AVIF, GIF, BMP and SVG files. Animated GIFs are converted from their first frame, and SVGs are rasterised. You can save as JPEG, PNG or WebP, and as AVIF in browsers that can encode it. ImagePress checks what your browser supports and only offers the formats it can really write.",
  },
  {
    q: "How does the target file size mode work?",
    a: "Enter a size in kilobytes and ImagePress encodes each image several times, searching for the highest quality that still lands under your target. If the lowest acceptable quality is still too big, it can shrink the dimensions step by step until the file fits. You can switch that off; images that cannot reach the target are then marked \"Over target\".",
  },
  {
    q: "What happens when I choose “Original” as the output format?",
    a: "ImagePress keeps the original format when the browser can save it. JPEG and PNG files stay in their own format. If the browser cannot encode WebP or AVIF, it tries PNG and keeps the original when converting would make the file larger. GIF, BMP and SVG files are saved as PNG to preserve transparency and sharp edges.",
  },
  {
    q: "How does PNG compression work?",
    a: "PNG is a lossless format, so the big savings come from reducing the number of colours to a palette of up to 256, the same technique dedicated PNG optimisers use. The quality slider controls the palette size. Turn off \"Reduce PNG colours\", or set quality to 100, to keep PNG output fully lossless.",
  },
  {
    q: "Can ImagePress increase the dimensions or file size of my images?",
    a: "Images are never enlarged unless you switch on \"Allow upscaling\". If re-encoding an image in the same format and size would produce a bigger file, ImagePress keeps the original bytes and marks the image \"Already optimised\".",
  },
  {
    q: "What happens to transparent images saved as JPEG?",
    a: "JPEG cannot store transparency, so see-through areas are filled with the background colour you choose (white by default). PNG, WebP and AVIF output keeps transparency.",
  },
  {
    q: "What do the fit modes mean when I set an exact size?",
    a: "Cover fills the whole size and crops whatever does not fit, which is ideal for thumbnails and social posts. Contain fits the whole image inside the size and pads the rest. Stretch forces the exact size and ignores the aspect ratio.",
  },
  {
    q: "Does ImagePress remove EXIF data and location information?",
    a: "Yes. Images are redrawn before they are saved, so camera details, GPS coordinates and other embedded metadata are not carried over. The picture is rotated correctly first, so photos keep their orientation. The one exception is an image marked \"Already optimised\": it is returned unchanged, including its metadata.",
  },
  {
    q: "How many images can I process at once?",
    a: "There is no fixed limit. Images are processed a few at a time in background threads so the page stays responsive, and each file can be up to 100 MB. The practical limit is your device's memory: hundreds of ordinary photos are fine, while many very large images may need to be done in smaller batches.",
  },
  {
    q: "Are my settings remembered?",
    a: "Yes. Your format, quality, resize, background and naming choices are saved in your browser's local storage and restored on your next visit. They never leave your device, and \"Reset all settings\" clears them.",
  },
];
