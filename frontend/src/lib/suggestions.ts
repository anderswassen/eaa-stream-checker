import type { Clause, Finding } from '../types/report';

export interface Suggestion {
  title: string;
  description: string;
  code?: string;
}

/** A short, generic fix for the most common kinds of finding, matched on the finding text. */
export function getSuggestion(finding: Finding, clause: Clause): Suggestion | null {
  const desc = finding.description.toLowerCase();

  if (desc.includes('alt') && (desc.includes('image') || desc.includes('img'))) {
    return {
      title: 'Add a text description to images',
      description:
        'Every <img> element needs an alt attribute that describes the image. Use alt="" only for images that are pure decoration.',
      code: `<!-- Before -->\n<img src="hero.jpg">\n\n<!-- After -->\n<img src="hero.jpg" alt="Live hockey match between Team A and Team B">`,
    };
  }

  if (desc.includes('contrast')) {
    return {
      title: 'Increase the contrast',
      description:
        'Text needs a contrast of at least 4.5 to 1 against its background, or 3 to 1 for large text (24px, or 18.5px bold). Controls and icons need 3 to 1.',
      code: `/* Before: too faint */\ncolor: #999;\nbackground: #fff;\n\n/* After: 7 to 1 */\ncolor: #595959;\nbackground: #fff;`,
    };
  }

  if (desc.includes('caption') || desc.includes('subtitle')) {
    return {
      title: 'Add captions',
      description:
        'Video with speech needs captions that are in time with the sound. Deliver WebVTT caption tracks in the HLS or DASH manifest and make sure the player shows a captions button.',
      code: `# HLS manifest (m3u8)\n#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="subs",\n  NAME="English",LANGUAGE="en",DEFAULT=YES,\n  URI="captions_en.m3u8"\n\n<!-- HTML5 video -->\n<video>\n  <track kind="captions" src="captions.vtt"\n    srclang="en" label="English" default>\n</video>`,
    };
  }

  if (desc.includes('audio description') || desc.includes('audio-description')) {
    return {
      title: 'Offer an audio description track',
      description:
        'Video where the picture carries information needs an audio description. Deliver it as its own audio track in the manifest and mark it so players can find it.',
      code: `# HLS manifest\n#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="audio",\n  NAME="Audio Description",LANGUAGE="en",\n  CHARACTERISTICS="public.accessibility.describes-video",\n  URI="audio_desc_en.m3u8"`,
    };
  }

  if (desc.includes('keyboard') || desc.includes('focus') || desc.includes('tabindex')) {
    return {
      title: 'Make it work with a keyboard',
      description:
        'Everything that can be clicked must also be reachable and usable with a keyboard, with a focus indicator that can be seen. Native HTML elements give you this for free.',
      code: `<!-- Use a real button instead of a div -->\n<button type="button" onclick="play()">\n  Play\n</button>\n\n<!-- Never remove the focus indicator without a replacement -->\nbutton:focus-visible {\n  outline: 2px solid currentColor;\n  outline-offset: 2px;\n}`,
    };
  }

  if (desc.includes('aria') && (desc.includes('label') || desc.includes('name'))) {
    return {
      title: 'Give controls a name',
      description:
        'A screen reader announces a control by its accessible name. Use visible text, or aria-label for controls that only show an icon.',
      code: `<!-- Icon-only button -->\n<button aria-label="Play video">\n  <svg aria-hidden="true">...</svg>\n</button>\n\n<!-- Form field -->\n<label for="search">Search</label>\n<input id="search" type="text">`,
    };
  }

  if (desc.includes('heading') && (desc.includes('order') || desc.includes('level') || desc.includes('skip'))) {
    return {
      title: 'Fix the heading order',
      description: 'Headings should follow each other in order: h1, then h2, then h3. Do not skip a level.',
      code: `<!-- Before: h2 is skipped -->\n<h1>Movie title</h1>\n<h3>Cast</h3>\n\n<!-- After -->\n<h1>Movie title</h1>\n<h2>Cast</h2>`,
    };
  }

  if (desc.includes('link') && (desc.includes('purpose') || desc.includes('text') || desc.includes('click here'))) {
    return {
      title: 'Say where the link goes',
      description: 'Link text should describe the destination. Avoid "click here" and "read more".',
      code: `<!-- Before -->\n<a href="/pricing">Click here</a>\n\n<!-- After -->\n<a href="/pricing">See subscription plans</a>`,
    };
  }

  if (clause.category === 'video' && (desc.includes('control') || desc.includes('player'))) {
    return {
      title: 'Make the player controls accessible',
      description:
        'Player controls need to work with a keyboard, show a visible focus indicator and carry a name that a screen reader can announce.',
      code: `<div role="group" aria-label="Video controls">\n  <button type="button" aria-label="Play">\n    <svg aria-hidden="true">...</svg>\n  </button>\n  <label for="vol">Volume</label>\n  <input id="vol" type="range" min="0" max="100" value="80">\n</div>`,
    };
  }

  return null;
}

/** The first suggestion that matches any finding of the clause. */
export function suggestionFor(clause: Clause): Suggestion | null {
  for (const f of clause.findings) {
    const s = getSuggestion(f, clause);
    if (s) return s;
  }
  return null;
}
