import { chromium } from 'playwright';

async function testBisnow() {
  const browser = await chromium.launch({ headless: false });
  const page = await browser.newPage();

  console.log('Navigating to Bisnow...');
  await page.goto('https://www.bisnow.com/', { waitUntil: 'networkidle', timeout: 60000 });

  console.log('Waiting for content...');
  await page.waitForTimeout(3000);

  // Extract article links
  const articleLinks = await page.evaluate(() => {
    const links = Array.from(document.querySelectorAll('a[href*="/news/"]'));
    return links.map(a => ({
      text: a.textContent?.trim().slice(0, 100) || '',
      href: (a as HTMLAnchorElement).href
    })).slice(0, 10);
  });

  console.log('Article links found:', articleLinks.length);
  console.log(JSON.stringify(articleLinks, null, 2));

  // Take screenshot
  await page.screenshot({ path: 'bisnow-screenshot.png', fullPage: true });
  console.log('Screenshot saved to bisnow-screenshot.png');

  await browser.close();
}

testBisnow().catch(console.error);
