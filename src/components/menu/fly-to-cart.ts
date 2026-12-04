/**
 * Animation « le plat vole jusqu'au panier » : une vignette part de la carte
 * cliquée et atterrit sur le premier élément visible marqué `data-cart-target`.
 */
export function flyToCart(source: Element | null, onLanded?: () => void): void {
  if (
    !source ||
    typeof window === 'undefined' ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    onLanded?.();
    return;
  }
  const from = source.getBoundingClientRect();
  const visual = source.querySelector('img') as HTMLImageElement | null;
  const svg = source.querySelector('svg');

  // On attend que la barre panier (mobile) ait le temps d'apparaître
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      const target = Array.from(
        document.querySelectorAll<HTMLElement>('[data-cart-target]')
      ).find((el) => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < window.innerHeight;
      });
      if (!target) {
        onLanded?.();
        return;
      }
      const to = target.getBoundingClientRect();
      const size = Math.min(from.width, from.height, 140);
      const ghost = document.createElement('div');
      ghost.setAttribute('aria-hidden', 'true');
      Object.assign(ghost.style, {
        position: 'fixed',
        left: `${from.left + from.width / 2 - size / 2}px`,
        top: `${from.top + from.height / 2 - size / 2}px`,
        width: `${size}px`,
        height: `${size}px`,
        borderRadius: '9999px',
        overflow: 'hidden',
        zIndex: '80',
        pointerEvents: 'none',
        boxShadow: '0 18px 40px -12px rgba(0,0,0,0.45), 0 0 0 3px #d9b26f',
        background: '#1b2029',
      } satisfies Partial<CSSStyleDeclaration>);
      if (visual?.complete && visual.naturalWidth > 0) {
        const img = visual.cloneNode() as HTMLImageElement;
        Object.assign(img.style, { width: '100%', height: '100%', objectFit: 'cover', position: 'static', opacity: '1', transform: 'none' });
        ghost.appendChild(img);
      } else if (svg) {
        const clone = svg.cloneNode(true) as SVGElement;
        clone.style.width = '100%';
        clone.style.height = '100%';
        ghost.appendChild(clone);
      }
      document.body.appendChild(ghost);

      const dx = to.left + to.width / 2 - (from.left + from.width / 2);
      const dy = to.top + to.height / 2 - (from.top + from.height / 2);
      const animation = ghost.animate(
        [
          { transform: 'translate(0,0) scale(1)', opacity: 1 },
          { transform: `translate(${dx * 0.45}px, ${dy * 0.45 - 90}px) scale(0.7)`, opacity: 1, offset: 0.5 },
          { transform: `translate(${dx}px, ${dy}px) scale(0.18)`, opacity: 0.6 },
        ],
        { duration: 720, easing: 'cubic-bezier(.45,.05,.4,1)' }
      );
      animation.onfinish = () => {
        ghost.remove();
        onLanded?.();
      };
    })
  );
}
