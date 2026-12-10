type EmbedAssets = (css: string, base?: string) => Promise<string>;
const assetUrl = /url\((?:"([^"]*)"|'([^']*)'|([^)]*))\)/g;

function dataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Could not encode a screenshot asset'));
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/** SVG images cannot fetch the app's fonts or class masks, so embed same-origin assets. */
function assetEmbedder(doc: Document): EmbedAssets {
  const assets = new Map<string, Promise<string>>();
  return async (css, base = doc.baseURI) => {
    const urls = [...css.matchAll(assetUrl)];
    if (!urls.length) return css;
    const embedded = await Promise.all(
      urls.map(async ([original, double, single, bare]) => {
        const path = (double ?? single ?? bare ?? '').trim();
        if (!path || path.startsWith('#') || path.startsWith('data:')) return original;
        const url = new URL(path, base);
        if (url.origin !== doc.location.origin) throw new Error('Screenshot asset is not local');
        let pending = assets.get(url.href);
        if (!pending) {
          pending = fetch(url).then(async (response) => {
            if (!response.ok) throw new Error('Could not read a screenshot asset');
            return dataUrl(await response.blob());
          });
          assets.set(url.href, pending);
        }
        return `url("${await pending}")`;
      }),
    );
    let next = 0;
    return css.replace(assetUrl, () => embedded[next++]!);
  };
}

function computedCss(style: CSSStyleDeclaration): string {
  return Array.from(style)
    .filter((property) => !property.startsWith('--'))
    .map((property) => `${property}:${style.getPropertyValue(property)};`)
    .join('');
}

function fontName(name: string): string {
  return name
    .trim()
    .replace(/^['"]|['"]$/g, '')
    .toLowerCase();
}

function collectFonts(
  rules: CSSRuleList,
  families: ReadonlySet<string>,
  embed: EmbedAssets,
): Promise<string>[] {
  return Array.from(rules).flatMap((rule) => {
    if (rule instanceof CSSFontFaceRule) {
      const family = fontName(rule.style.getPropertyValue('font-family'));
      return families.has(family)
        ? [embed(rule.cssText, rule.parentStyleSheet?.href ?? undefined)]
        : [];
    }
    return rule instanceof CSSGroupingRule ? collectFonts(rule.cssRules, families, embed) : [];
  });
}

/**
 * Lays a copy of `element` out at `width` CSS pixels for a narrower image. The copy sits
 * beside the element, so it inherits what the element inherits (surface, fonts, language), in
 * an inert, hidden-from-readers wrapper fixed far above and left of the page, where it neither
 * shows, takes focus, nor adds to anything's scroll. The caller removes it.
 */
function stage(element: HTMLElement, width: number): { copy: HTMLElement; wrapper: HTMLElement } {
  const wrapper = element.ownerDocument.createElement('div');
  wrapper.setAttribute('inert', '');
  wrapper.setAttribute('aria-hidden', 'true');
  wrapper.setAttribute('data-screenshot-stage', '');
  wrapper.style.cssText = `position:fixed;top:-100000px;left:-100000px;width:${width}px;pointer-events:none;`;
  const copy = element.cloneNode(true) as HTMLElement;
  // The copy must not answer for the element: no duplicate ids for labels or lookups to find.
  for (const node of [copy, ...copy.querySelectorAll('[id]')]) node.removeAttribute('id');
  copy.style.margin = '0';
  wrapper.append(copy);
  element.after(wrapper);
  return { copy, wrapper };
}

async function renderPng(element: HTMLElement, maxWidth: number): Promise<Blob> {
  // A wider element is drawn as it lays out at the cap, at full size rather than shrunk.
  if (element.getBoundingClientRect().width <= maxWidth) return drawPng(element);
  const { copy, wrapper } = stage(element, maxWidth);
  try {
    return await drawPng(copy);
  } finally {
    wrapper.remove();
  }
}

async function drawPng(element: HTMLElement): Promise<Blob> {
  const doc = element.ownerDocument;
  const { width, height } = element.getBoundingClientRect();
  if (!width || !height) throw new Error('There is nothing to capture');
  const clone = element.cloneNode(true) as HTMLElement;
  const embed = assetEmbedder(doc);
  const fonts = new Set<string>();
  const pseudos: Promise<string>[] = [];
  const copies = [clone, ...clone.querySelectorAll('*')];

  const styles = [element, ...element.querySelectorAll('*')].map(async (node, index) => {
    const copy = copies[index]!;
    const style = getComputedStyle(node);
    for (const name of style.fontFamily.split(',')) fonts.add(fontName(name));
    for (const pseudo of ['::before', '::after']) {
      const generated = getComputedStyle(node, pseudo);
      if (!generated.content || generated.content === 'none' || generated.content === 'normal') {
        continue;
      }
      copy.setAttribute('data-screenshot-node', String(index));
      pseudos.push(embed(`[data-screenshot-node="${index}"]${pseudo}{${computedCss(generated)}}`));
    }
    const css = await embed(computedCss(style));
    const margin = index === 0 ? 'margin:0;' : '';
    copy.setAttribute('style', `${css}animation:none;transition:none;${margin}`);
  });
  const fontRules = Array.from(doc.styleSheets).flatMap((sheet) =>
    sheet.href && new URL(sheet.href, doc.baseURI).origin !== doc.location.origin
      ? []
      : collectFonts(sheet.cssRules, fonts, embed),
  );
  const [embeddedRules] = await Promise.all([
    Promise.all([...fontRules, ...pseudos]),
    Promise.all(styles),
  ]);
  const rules = doc.createElement('style');
  rules.textContent = embeddedRules.join('\n');
  clone.prepend(rules);

  const markup = new XMLSerializer().serializeToString(clone);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><foreignObject width="100%" height="100%">${markup}</foreignObject></svg>`;
  const image = new Image();
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await image.decode();

  // One image pixel per CSS pixel: a compact image whose text reads at the size it shows.
  const scale = Math.min(1, 16_384 / Math.max(width, height));
  const canvas = doc.createElement('canvas');
  canvas.width = Math.ceil(width * scale);
  canvas.height = Math.ceil(height * scale);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Could not render the screenshot');
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) =>
    canvas.toBlob((png) => {
      if (png) resolve(png);
      else reject(new Error('Could not render the screenshot'));
    }),
  );
}

export interface ElementImageOptions {
  /**
   * The widest the image may be, in CSS pixels (one image pixel each). An element wider than
   * this is laid out again at this width for the image; a narrower one keeps its own width.
   */
  maxWidth?: number;
}

/**
 * Puts a PNG of `element` on the clipboard. Starts the clipboard write during the click,
 * while the PNG is still rendering.
 */
export async function copyElementImage(
  element: HTMLElement,
  { maxWidth = Number.POSITIVE_INFINITY }: ElementImageOptions = {},
): Promise<void> {
  const clipboard = navigator.clipboard;
  if (!clipboard?.write || typeof ClipboardItem === 'undefined') {
    throw new Error('Image clipboard unavailable');
  }

  const png = Promise.resolve().then(() => renderPng(element, maxWidth));
  const item = new ClipboardItem({ 'image/png': png });
  await Promise.all([png, clipboard.write([item])]);
}
