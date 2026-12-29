// Finds Chrome for the browser check and the film. Needs `npm i` (playwright-core) and a Chrome or Chromium.
import { chromium } from 'playwright-core';

export async function openBrowser() {
  const args = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
  const executablePath = process.env.REAL_ROADS_CHROME;
  return chromium.launch(executablePath ? { executablePath, args } : { channel: 'chrome', args });
}

/** Moves the game on without drawing, then draws one frame. For pages opened with ?manual. */
export const skipTo = (page, seconds) => page.evaluate((t) => {
  const { renderer } = window.realRoads.stage;
  const { render } = renderer;
  renderer.render = () => {};
  for (let i = 0; i < Math.round(t * 30) - 1; i++) window.realRoads.advance(1 / 30);
  renderer.render = render;
  window.realRoads.advance(1 / 30);
}, seconds);
