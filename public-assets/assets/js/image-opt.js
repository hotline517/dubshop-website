// Generated list of images that have a lighter copy in assets/images-opt/ (max 1000px JPEG).
// Originals in assets/images/ are never modified. Regenerate this list when adding large photos.
window.DUB_OPT = new Set([
  "assets/images/4x4/Option_4WD/x4-1-1.jpg",
  "assets/images/4x4/Option_4WD/x4-10-1.jpg",
  "assets/images/4x4/Option_4WD/x4-12-1.jpg",
  "assets/images/4x4/Option_4WD/x4-13-1.jpg",
  "assets/images/4x4/Option_4WD/x4-14-1.jpg",
  "assets/images/4x4/Option_4WD/x4-15-1.jpg",
  "assets/images/4x4/Option_4WD/x4-17-1.jpg",
  "assets/images/4x4/Option_4WD/x4-18-1.jpg",
  "assets/images/4x4/Option_4WD/x4-2-1.png",
  "assets/images/4x4/Option_4WD/x4-3-1.png",
  "assets/images/4x4/Option_4WD/x4-4-1.jpg",
  "assets/images/4x4/Option_4WD/x4-5-1.jpg",
  "assets/images/4x4/Option_4WD/x4-6-1.jpg",
  "assets/images/4x4/Option_4WD/x4-7-1.png",
  "assets/images/4x4/Option_4WD/x4-8-1.png",
  "assets/images/4x4/Option_4WD/x4-9-1.jpg",
  "assets/images/mags/BlackMamba/blackmamba-5840-devastator-1397-sdbz-18.jpg",
  "assets/images/mags/TSR/tsr16-02-tc105x-gunmetal.jpg",
  "assets/images/mags/TSR/tsr16-03-ctwgt-black.jpg",
  "assets/images/mags/TSR/tsr16-05-ctwgt-hyper-black-lip.jpg",
  "assets/images/mags/TSR/tsr16-07-t2ff-gray-1397pcd.jpg",
  "assets/images/mags/Vortek/vortek_01.jpg",
  "assets/images/mags/Vortek/vortek_02.jpg",
  "assets/images/mags/Vortek/vortek_03.jpg",
  "assets/images/mags/Vortek/vortek_04.jpg",
  "assets/images/mags/Vortek/vortek_05.jpg",
  "assets/images/mags/Vortek/vortek_06.jpg",
  "assets/images/mags/Vortek/vortek_07.jpg",
  "assets/images/mags/Vortek/vortek_08.jpg",
  "assets/images/mags/Vortek/vortek_09.jpg",
  "assets/images/mags/Vortek/vortek_10.jpg",
]);
// Returns the optimized copy of an image path when one exists, otherwise the original.
window.optImg = function (path) {
  if (!path) return path;
  if (!window.DUB_OPT.has(path)) return path;
  return path.replace('assets/images/', 'assets/images-opt/').replace(/\.(png|jpg|JPG)$/, '.jpg');
};
// <img onerror> handler: if the optimized copy fails, try the original once;
// if the original is missing too, hide the <img> and mark its frame "Photo coming soon".
window.optFallback = function (img, original) {
  if (!img.dataset.fellBack && original && img.getAttribute('src') !== original) {
    img.dataset.fellBack = '1';
    img.src = original;
    return;
  }
  var frame = img.closest('[data-media]');
  if (frame) frame.classList.add('is-missing');
  img.remove();
};

// Any <img data-orig="..."> that fails to load: try the original file, then show "Photo coming soon".
document.addEventListener('error', (e) => {
  const img = e.target;
  if (img && img.tagName === 'IMG' && img.dataset && 'orig' in img.dataset) window.optFallback(img, img.dataset.orig);
}, true);
