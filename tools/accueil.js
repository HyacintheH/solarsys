// Refait les deux images d'accueil (img/accueil/fond-*.webp) à partir du simulateur, sans son interface.
// À relancer quand le décor du décollage change. Demande Node, Playwright et cwebp ou Pillow ensuite :
//   node tools/accueil.js http://localhost:8080 /tmp   → /tmp/fond-paysage.png et /tmp/fond-portrait.png
//   puis conversion WebP, qualité 74.
// Champ vertical fixe dans la scène : une image large, calée sur la hauteur, tombe juste sur tout écran.
const { chromium } = require("playwright");

(async () => {
  const [site, out] = process.argv.slice(2);
  const browser = await chromium.launch({
    executablePath: process.env.CHROME,
    args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox"],
  });
  for (const [name, width, height, phone] of [["paysage", 2592, 1080, false], ["portrait", 1050, 1400, true]]) {
    const context = await browser.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone });
    await context.route(/^https?:\/\/(?!localhost)/, (route) => route.abort());
    const page = await context.newPage();
    await page.goto(site);
    await page.waitForSelector("#launch-overlay.ready", { state: "attached", timeout: 90000 });
    await page.addStyleTag({ content: "#launch-overlay { display: none !important; }" });
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${out}/fond-${name}.png`, timeout: 90000 });
    await context.close();
  }
  await browser.close();
})();
