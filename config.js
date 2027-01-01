/* Every address under wos-svs-2931.pages.dev, such as beta.wos-svs-2931.pages.dev, is a test page: Cloudflare makes one for each branch that
   isn't live. There the page stays a demo with made-up players, so that no test can reach the real Sheet or Firebase. It goes by the address,
   and not by the branch, so this file is the same everywhere and can't be lost or mixed up when a tested change goes live (README.md, "The beta page"). */
window.SVS_BETA = /\.wos-svs-2931\.pages\.dev\.?$/i.test(window.location.hostname);
/* The web app address from "Deploy > New deployment" in the private Google Sheet (docs/SETUP.md, steps 4 and 5).
   It ends in /exec. It is not the Sheet's own link, and it gives nobody access to the Sheet.
   While it is empty, the page runs as a demo with made-up players and saves nothing. */
window.SVS_BACKEND = window.SVS_BETA ? '' : 'https://script.google.com/macros/s/AKfycbzza0KbwzQSaKARjjikIXP2uR0tWxbjQS3uT9heZUE6nhj1Myd0v3c8JrCGGpJWRoQO0Q/exec';
