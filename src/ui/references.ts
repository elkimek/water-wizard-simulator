/**
 * Verified canonical wizard.talk thread & PDF reference catalog.
 * Every URL below was live-verified (HTTP 200) against wizard.talk.
 */

export interface WizardRef {
  id: number;
  slug: string;
  title: string;
}

export const RABBITHOLE_PDF_URL = 'https://wizard.talk/rabbithole.pdf';

export const WIZARD_THREADS: Record<number, WizardRef> = {
  21: { id: 21, slug: '21-storage', title: 'Storage (Vinolok Glass & Shelf Life)' },
  47: { id: 47, slug: '47-lesson-2-making-the-fountain-of-youth', title: 'Lesson 2: Making the Fountain of Youth' },
  49: { id: 49, slug: '49-electrodes', title: 'Electrodes (Platinum & Shallow Dip)' },
  74: { id: 74, slug: '74-how-to-measure-charge', title: 'How to Measure Charge (1 µF Cap + Multimeter)' },
  149: { id: 149, slug: '149-the-next-frontier-hcoo-instead-of-oh', title: 'The Next Frontier: HCOO⁻ instead of OH⁻' },
  176: { id: 176, slug: '176-cursed-water', title: 'Cursed Water' },
  400: { id: 400, slug: '400-frequently-asked-questions', title: 'Frequently Asked Questions' },
  448: { id: 448, slug: '448-introducing-the-super-zapper', title: 'Introducing: The Super-Zapper' },
  486: { id: 486, slug: '486-disposing-cursed-water', title: 'Disposing Cursed Water' },
  547: {
    id: 547,
    slug: '547-i-did-the-capacitor-in-series-with-ground-thing-how-to-interpret-it',
    title: 'Capacitor-in-Series Measurement — How to Interpret It',
  },
  555: { id: 555, slug: '555-i-tried-the-new-method', title: 'I Tried the New Method (2-Vessel Hypercharging)' },
  558: { id: 558, slug: '558-some-questions-regarding-the-new-method', title: 'Questions Regarding the New Method' },
  560: { id: 560, slug: '560-new-method-setup-check', title: 'New Method Setup Check' },
  562: { id: 562, slug: '562-what-to-expect-from-new-method', title: 'What to Expect from New Method (2 MΩ Backwash Rule)' },
  593: { id: 593, slug: '593-the-spinjitzu-test', title: 'The "Spinjitzu" Test' },
  661: { id: 661, slug: '661-which-side-is-negativepositive', title: 'Which Side is Negative / Positive? (Flame & Diode Check)' },
  664: {
    id: 664,
    slug: '664-storage-and-disposal-reagent-bottles-and-pvc-capsules',
    title: 'Storage & Disposal: Reagent Bottles, Silicone Oil & Capsules',
  },
  707: {
    id: 707,
    slug: '707-hypercharger-setup-reusing-cw-for-consecutive-charges',
    title: 'Hypercharger Setup — Reusing CW for Consecutive Charges?',
  },
  711: {
    id: 711,
    slug: '711-trouble-with-the-beginner-method-9v-battery-etc',
    title: 'Trouble with the Beginner Method (9V Battery, etc.)',
  },
  727: {
    id: 727,
    slug: '727-electrical-gloves-for-the-new-supercharged-bottles',
    title: 'Electrical Gloves for Supercharged Bottles',
  },
  756: {
    id: 756,
    slug: '756-extended-hypercharging-bw-loses-viscosity-while-cw-gains-it',
    title: 'Extended Hypercharging: BW Loses Viscosity While CW Gains It',
  },
};

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Safely escapes plain text and converts every verified `#<id>` wizard.talk thread citation
 * and `rabbithole.pdf` citation into a clickable link opening the real online source.
 */
export function linkifyReferences(text: string): string {
  let html = escapeHtml(text);

  // Linkify rabbithole.pdf -> https://wizard.talk/rabbithole.pdf
  html = html.replace(/\brabbithole\.pdf\b/gi, () => {
    return `<a class="ref-link pdf-ref" href="${RABBITHOLE_PDF_URL}" target="_blank" rel="noopener noreferrer" title="Open official Water Wizard Beginner PDF (wizard.talk/rabbithole.pdf)">📄 rabbithole.pdf ↗</a>`;
  });

  // Linkify verified wizard.talk thread IDs (#562, #74, #661, etc.), skipping Cycle #1 / Rule #1 / Post #3 / Wizard #6
  html = html.replace(/(^|[^A-Za-z0-9_])#(\d{2,4})\b/g, (full, prefix: string, numStr: string, offset: number, src: string) => {
    const id = Number(numStr);
    const ref = WIZARD_THREADS[id];
    if (!ref) return full;
    const before = src.slice(Math.max(0, offset - 12), offset + prefix.length);
    if (/(Cycle|Rule|Post|Wizard|LIFT)\s*$/i.test(before)) return full;
    const url = `https://wizard.talk/d/${ref.slug}`;
    const safeTitle = escapeHtml(`wizard.talk #${ref.id}: ${ref.title}`);
    return `${prefix}<a class="ref-link" href="${url}" target="_blank" rel="noopener noreferrer" title="${safeTitle}">#${ref.id} ↗</a>`;
  });

  return html;
}
