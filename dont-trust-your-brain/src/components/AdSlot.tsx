import { useEffect, useRef } from 'react';
import siteConfig from '../../site.config.json';

declare global {
  interface Window {
    adsbygoogle?: unknown[];
  }
}

const { resultSlot } = siteConfig.adsense;
const publisherId = siteConfig.adsense.publisherId.trim().replace(/^ca-/, '');

/**
 * One AdSense unit for the results screen. Renders nothing until both the
 * publisher ID and `resultSlot` are set in site.config.json.
 * The AdSense script itself is in the page <head> (see site/plugin.ts).
 * Never use this on the Game page: Google does not allow these ads on game screens.
 */
export function AdSlot() {
  const ref = useRef<HTMLModElement>(null);
  const enabled = Boolean(publisherId && resultSlot);

  useEffect(() => {
    const element = ref.current;
    // `requested` stops React StrictMode from asking for the same ad twice.
    if (!enabled || !element || element.dataset.requested) return;
    element.dataset.requested = 'true';
    try {
      (window.adsbygoogle ??= []).push({});
    } catch (error) {
      console.warn('[ads] Could not request an ad.', error);
    }
  }, [enabled]);

  if (!enabled) return null;
  return (
    <aside className="ad-slot" aria-label="Advertisement">
      <span>Advertisement</span>
      <ins
        ref={ref}
        className="adsbygoogle"
        style={{ display: 'block' }}
        data-ad-client={`ca-${publisherId}`}
        data-ad-slot={resultSlot}
        data-ad-format="auto"
        data-full-width-responsive="true"
      />
    </aside>
  );
}
