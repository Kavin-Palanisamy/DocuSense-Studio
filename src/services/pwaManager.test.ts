import assert from 'node:assert/strict';
import test from 'node:test';
import { isAndroidBrowser, isIosSafari } from './pwaManager.ts';

test('isIosSafari detects iPhone/iPad Safari and excludes Chrome/Firefox on iOS', () => {
  const iphoneSafari =
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1';
  const iphoneChrome =
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/123.0.0.0 Mobile/15E148 Safari/604.1';
  const androidChrome =
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Mobile Safari/537.36';

  assert.equal(isIosSafari(iphoneSafari), true);
  assert.equal(isIosSafari(iphoneChrome), false);
  assert.equal(isIosSafari(androidChrome), false);
});

test('isAndroidBrowser detects Android user agents', () => {
  const androidChrome =
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Mobile Safari/537.36';
  const desktopWin =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36';

  assert.equal(isAndroidBrowser(androidChrome), true);
  assert.equal(isAndroidBrowser(desktopWin), false);
});
