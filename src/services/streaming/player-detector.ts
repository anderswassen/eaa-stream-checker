import type { Page } from 'playwright-core';
import type { DetectedPlayer, MediaElementInfo, PlayerSDK } from './types.js';

interface SDKProbe {
  sdk: PlayerSDK;
  detect: string; // JS expression that returns truthy if SDK is present
  version: string; // JS expression that returns version string or null
  containerSelector: string; // CSS selector for the player container
}

const SDK_PROBES: SDKProbe[] = [
  {
    sdk: 'hls.js',
    detect: `typeof window.Hls !== 'undefined' || window.__eaaDeepFind('script[src*="hls.js"], script[src*="hls.min.js"]') !== null`,
    version: `typeof window.Hls !== 'undefined' && window.Hls.version ? window.Hls.version : null`,
    containerSelector: 'video',
  },
  {
    sdk: 'dash.js',
    detect: `typeof window.dashjs !== 'undefined' || window.__eaaDeepFind('script[src*="dash.all"], script[src*="dash.js"]') !== null`,
    version: `typeof window.dashjs !== 'undefined' && window.dashjs.Version ? window.dashjs.Version : null`,
    containerSelector: 'video',
  },
  {
    sdk: 'shaka',
    detect: `typeof window.shaka !== 'undefined' || window.__eaaDeepFind('script[src*="shaka-player"]') !== null`,
    version: `typeof window.shaka !== 'undefined' && window.shaka.Player && window.shaka.Player.version ? window.shaka.Player.version : null`,
    containerSelector: 'video',
  },
  {
    sdk: 'videojs',
    detect: `typeof window.videojs !== 'undefined' || window.__eaaDeepFind('.video-js') !== null`,
    version: `typeof window.videojs !== 'undefined' && window.videojs.VERSION ? window.videojs.VERSION : null`,
    containerSelector: '.video-js',
  },
  {
    sdk: 'jwplayer',
    detect: `typeof window.jwplayer !== 'undefined' || window.__eaaDeepFind('.jwplayer') !== null`,
    version: `typeof window.jwplayer !== 'undefined' && window.jwplayer.version ? window.jwplayer.version : null`,
    containerSelector: '.jwplayer',
  },
  {
    sdk: 'bitmovin',
    detect: `typeof window.bitmovin !== 'undefined' || window.__eaaDeepFind('[class*="bitmovin"], bitmovin-player, [id*="bitmovin"]') !== null`,
    version: `typeof window.bitmovin !== 'undefined' && window.bitmovin.player && window.bitmovin.player.Player && window.bitmovin.player.Player.version ? window.bitmovin.player.Player.version : null`,
    containerSelector: '[class*="bitmovin"], bitmovin-player, [id*="bitmovin"]',
  },
  {
    sdk: 'plyr',
    detect: `typeof window.Plyr !== 'undefined' || window.__eaaDeepFind('.plyr') !== null`,
    version: `typeof window.Plyr !== 'undefined' && window.Plyr.version ? window.Plyr.version : null`,
    containerSelector: '.plyr',
  },
  {
    sdk: 'eyevinn',
    detect: `window.__eaaDeepFind('eyevinn-video') !== null`,
    version: `null`,
    containerSelector: 'eyevinn-video',
  },
];

async function detectMediaElements(page: Page): Promise<MediaElementInfo[]> {
  return page.evaluate(() => {
    const elements: Array<{
      tagName: 'video' | 'audio';
      selector: string;
      src: string | null;
      hasTracks: boolean;
      trackCount: number;
    }> = [];

    // Build a best-effort, RESOLVABLE selector. A descendant selector cannot
    // cross a shadow boundary, so if the element lives inside a shadow root we
    // collapse to the host's selector (a custom element, resolvable via
    // __eaaDeepFind, whose shadow tree we can then pierce).
    const buildSelector = (el: Element): string => {
      const root = el.getRootNode();
      if (root instanceof ShadowRoot) return buildSelector(root.host);
      if (el.id) return `#${el.id}`;
      const tag = el.tagName.toLowerCase();
      if (tag.includes('-')) return tag; // custom element — resolvable on its own
      const parent = el.parentElement;
      if (!parent) return tag;
      const siblings = Array.from(parent.children).filter(
        (c) => c.tagName === el.tagName
      );
      if (siblings.length === 1) return `${buildSelector(parent)} > ${tag}`;
      const index = siblings.indexOf(el) + 1;
      return `${buildSelector(parent)} > ${tag}:nth-of-type(${index})`;
    };

    for (const tag of ['video', 'audio'] as const) {
      window.__eaaDeepAll(tag).forEach((el) => {
        const mediaEl = el as HTMLVideoElement | HTMLAudioElement;
        const tracks = window.__eaaDeepAll('track', el);
        elements.push({
          tagName: tag,
          selector: buildSelector(el),
          src: mediaEl.src || mediaEl.querySelector('source')?.src || null,
          hasTracks: tracks.length > 0,
          trackCount: tracks.length,
        });
      });
    }

    return elements;
  });
}

export async function detectPlayers(page: Page): Promise<DetectedPlayer[]> {
  const players: DetectedPlayer[] = [];
  const mediaElements = await detectMediaElements(page);

  // Probe each known SDK
  for (const probe of SDK_PROBES) {
    const detected = await page.evaluate(probe.detect).catch(() => false);
    if (detected) {
      const version = await page
        .evaluate(probe.version)
        .catch(() => null) as string | null;

      // Find the container element
      const containerExists = await page
        .$(probe.containerSelector)
        .then((el) => el !== null)
        .catch(() => false);

      players.push({
        sdk: probe.sdk,
        version,
        containerSelector: containerExists ? probe.containerSelector : 'body',
        mediaElements,
      });
    }
  }

  // If no SDK detected but media elements exist, mark as native
  if (players.length === 0 && mediaElements.length > 0) {
    // Find the nearest ancestor that contains both the media element and controls
    const containerSelector = await page.evaluate((mediaSelector) => {
      const media =
        window.__eaaDeepFind(mediaSelector) ??
        window.__eaaDeepFind('video, audio');
      if (!media) return mediaSelector;

      // Walk up the ancestor chain, crossing shadow boundaries via the host,
      // to the nearest element that also contains the player controls.
      const parentOf = (el: Element): Element | null =>
        el.parentElement ??
        ((el.getRootNode() as ShadowRoot).host as Element | undefined ?? null);

      const controlsSel =
        'button, [role="button"], input[type="range"], [role="slider"]';

      let current: Element | null = parentOf(media);
      while (current && current !== document.body) {
        // A custom element that hosts the video is almost always the player
        // wrapper (controls live in its shadow root).
        const tag = current.tagName.toLowerCase();
        const hasControls =
          window.__eaaDeepAll(controlsSel, current).length > 0;
        if (tag.includes('-') || hasControls) {
          if (current.id) return `#${current.id}`;
          if (tag.includes('-')) return tag;
          const cls = Array.from(current.classList).slice(0, 2).join('.');
          return cls ? `${tag}.${cls}` : tag;
        }
        current = parentOf(current);
      }

      return mediaSelector;
    }, mediaElements[0].selector);

    players.push({
      sdk: 'native',
      version: null,
      containerSelector,
      mediaElements,
    });
  }

  return players;
}
