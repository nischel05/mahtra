/* Maht Ra: page script. The loader, the header, the section reveal, the
   About panel, the enquiry shortcut and the product page's variant picker.
   The sand field is assets/sand.js, loaded by the hero section after this
   file; it reports to the loader through window.MahtRa. */
(() => {
  'use strict';

  const MahtRa = window.MahtRa = window.MahtRa || {};
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* =================================================================
     Loader: plaster, the logo, and a real 0-100%
     Progress is the actual work: fonts, the sand being built, and the
     film's first frame. Shown once per visit. Under reduced motion the
     number does not count and the plaster does not fade.
     ================================================================= */

  const loader = document.querySelector('.loader');
  const LOAD_WEIGHTS = { fonts: 0.1, sand: 0.75, film: 0.15 };
  const loadDone = { fonts: 0, sand: 0, film: 0 };
  MahtRa.loaderReport = (task, fraction) => {
    loadDone[task] = Math.max(loadDone[task], Math.min(1, fraction));
  };
  // Without the hero there is no sand or film to wait for.
  if (!document.querySelector('.hero')) {
    MahtRa.loaderReport('sand', 1);
    MahtRa.loaderReport('film', 1);
  }

  if (loader) {
    loader.style.animation = 'none';   // the script is running: cancel the no-JS failsafe
    const quiet = reducedMotion;
    let seen = false;
    try { seen = window.sessionStorage.getItem('mahtra-seen') === '1'; } catch (e) { /* storage blocked */ }

    if (seen) {
      loader.remove();
    } else {
      document.documentElement.classList.add('is-loading');
      const pct = loader.querySelector('.loader__pct');
      let shown = 0, finished = false;
      const total = () => Object.keys(LOAD_WEIGHTS).reduce((sum, k) => sum + LOAD_WEIGHTS[k] * loadDone[k], 0);

      const finish = () => {
        if (finished) return;
        finished = true;
        pct.textContent = '100%';
        try { window.sessionStorage.setItem('mahtra-seen', '1'); } catch (e) { /* storage blocked */ }
        setTimeout(() => {
          document.documentElement.classList.remove('is-loading');
          loader.classList.add('is-done');
          setTimeout(() => loader.remove(), quiet ? 0 : 700);
        }, quiet ? 0 : 280);
      };

      // The number eases toward the real figure and never runs ahead of it.
      const tick = () => {
        if (finished) return;
        const target = total() * 100;
        shown = quiet ? target : Math.min(target, shown + Math.max(0.6, (target - shown) * 0.14));
        pct.textContent = Math.floor(shown) + '%';
        if (target >= 100 && shown >= 99.5) finish();
        else requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);

      if (document.fonts && document.fonts.ready) {
        document.fonts.ready.then(() => MahtRa.loaderReport('fonts', 1));
      } else {
        MahtRa.loaderReport('fonts', 1);
      }
      // A slow network should not hold the page: the film counts as done
      // after 3.5s, and the whole loader gives way after 8s.
      setTimeout(() => MahtRa.loaderReport('film', 1), 3500);
      setTimeout(finish, 8000);
    }
  }

  /* =================================================================
     2. Header
     Over the hero: corner glyphs. Once the hero has scrolled away, or
     on any page without one, a limestone bar.
     ================================================================= */

  const heroBox = document.querySelector('.hero-sentinel');
  let barOn = !heroBox;
  MahtRa.onGlyphMode = null;   // set by the sand field to re-ink the glyphs

  const setBar = on => {
    barOn = on;
    const header = document.querySelector('.site-header');
    if (!header || header.classList.contains('is-bar') === on) return;
    header.classList.toggle('is-bar', on);
    if (!on && MahtRa.onGlyphMode) MahtRa.onGlyphMode();
  };

  if (heroBox) {
    const headerHeight = 64;
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(entries => {
        setBar(!entries[entries.length - 1].isIntersecting);
      }, { rootMargin: -headerHeight + 'px 0px 0px 0px' }).observe(heroBox);
    } else {
      const check = () => setBar(window.scrollY >= heroBox.offsetHeight - headerHeight);
      window.addEventListener('scroll', check, { passive: true });
      check();
    }
  } else {
    setBar(true);
  }

  /* =================================================================
     3. Section reveal
     ================================================================= */

  let reveal = null;
  if ('IntersectionObserver' in window && !reducedMotion) {
    // Each child is watched on its own, so a tall one-column list does not
    // hold its first tile back. Children that arrive together are
    // staggered 70ms apart; past the sixth they share the sixth delay.
    reveal = new IntersectionObserver((entries, observer) => {
      const arriving = entries
        .filter(entry => entry.isIntersecting)
        .map(entry => entry.target)
        .sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) ? -1 : 1);
      arriving.forEach((el, i) => {
        observer.unobserve(el);
        el.style.transitionDelay = Math.min(i, 5) * 70 + 'ms';
        el.classList.add('is-revealed');
      });
    }, { threshold: 0.15 });
  }
  const watchReveal = root => {
    if (!reveal) return;
    root.querySelectorAll('[data-reveal]').forEach(group => {
      Array.from(group.children).forEach(child => {
        child.classList.add('will-reveal');
        reveal.observe(child);
      });
    });
  };
  // Not in the theme editor: there, a section the client is editing must
  // never sit hidden waiting for a scroll.
  if (!window.Shopify || !window.Shopify.designMode) watchReveal(document);

  /* Enquire links jump to the form with their piece already chosen. */
  document.addEventListener('click', e => {
    const link = e.target.closest('a[data-piece]');
    if (!link) return;
    const select = document.getElementById('enquiry-piece');
    if (!select) return;
    const option = Array.from(select.options).find(o => o.dataset.handle === link.dataset.piece);
    if (option) select.value = option.value;
  });

  /* =================================================================
     About panel: opened by any link to #about on this page, or by
     arriving at #about. Looked up on each use, so the theme editor can
     re-render the section without breaking it.
     ================================================================= */

  const getAbout = () => {
    const el = document.getElementById('about');
    return el && typeof el.showModal === 'function' ? el : null;
  };
  const samePage = a => a.host === window.location.host && a.pathname === window.location.pathname;
  const bareUrl = () => window.location.pathname + window.location.search;
  let aboutTrigger = null;

  const openAbout = from => {
    const about = getAbout();
    if (!about) return false;
    aboutTrigger = from;
    document.documentElement.classList.add('has-panel');
    if (!about.open) about.showModal();
    about.scrollTop = 0;
    if (window.location.hash !== '#about') history.replaceState(null, '', bareUrl() + '#about');
    return true;
  };
  // Tidy up here rather than on the dialog's close event: that event is
  // queued, and the page must be unlocked before a link's jump lands.
  const closeAbout = giveFocusBack => {
    const about = getAbout();
    document.documentElement.classList.remove('has-panel');
    if (about && about.open) about.close();
    if (window.location.hash === '#about') history.replaceState(null, '', bareUrl());
    if (giveFocusBack && aboutTrigger) aboutTrigger.focus();
  };

  document.addEventListener('click', e => {
    const about = getAbout();
    if (!about) return;
    const link = e.target.closest('a[href]');
    if (link && link.hash === '#about' && samePage(link)) {
      e.preventDefault();
      openAbout(link);
      return;
    }
    if (!about.open) return;
    if (e.target.closest('.about-panel__close')) { closeAbout(true); return; }
    // A click on the backdrop lands on the dialog element itself.
    if (e.target === about) { closeAbout(true); return; }
    // Links inside About to the page (the collection) close it, then jump.
    if (link && about.contains(link) && link.hash && samePage(link)) closeAbout(false);
  });
  document.addEventListener('keydown', e => {
    const about = getAbout();
    if (e.key === 'Escape' && about && about.open) { e.preventDefault(); closeAbout(true); }
  });
  document.addEventListener('close', e => {
    if (e.target && e.target.id === 'about') document.documentElement.classList.remove('has-panel');
  }, true);

  if (window.location.hash === '#about') openAbout(null);
  window.addEventListener('hashchange', () => {
    if (window.location.hash === '#about') openAbout(null);
  });

  /* =================================================================
     Product page: the variant picker
     Only rendered when the product has variants. Each option is a row of
     pills; the chosen combination sets the variant id the form sends.
     ================================================================= */

  const pieceForm = document.querySelector('[data-piece-form]');
  const variantData = document.getElementById('piece-variants');
  if (pieceForm && variantData) {
    const data = JSON.parse(variantData.textContent);
    const pickers = Array.from(document.querySelectorAll('[data-option-index]'));
    const idInput = pieceForm.querySelector('input[name="id"]');
    const addButton = pieceForm.querySelector('.piece__add');
    const priceEl = document.querySelector('.piece__price');

    const update = () => {
      const chosen = pickers.map(fs => {
        const input = fs.querySelector('input:checked');
        return input ? input.value : null;
      });
      const variant = data.variants.find(v => v.options.every((o, i) => o === chosen[i]));
      if (!variant) {
        addButton.disabled = true;
        addButton.textContent = data.labels.unavailable;
        return;
      }
      idInput.value = variant.id;
      if (priceEl) priceEl.textContent = variant.price;
      addButton.disabled = !variant.available;
      addButton.textContent = variant.available ? data.labels.add : data.labels.soldOut;
      history.replaceState(null, '', window.location.pathname + '?variant=' + variant.id);
    };
    pickers.forEach(fs => fs.addEventListener('change', update));
  }

  /* =================================================================
     Theme editor
     ================================================================= */

  document.addEventListener('shopify:section:load', e => {
    // The sand field keeps a lot of state in one closure; a fresh page is
    // the honest way to rebuild it.
    if (e.target.querySelector('.hero')) { window.location.reload(); return; }
    if (e.target.querySelector('.site-header')) {
      const header = e.target.querySelector('.site-header');
      header.classList.toggle('is-bar', barOn);
    }
  });
  document.addEventListener('shopify:section:select', e => {
    if (e.target.querySelector('#about')) openAbout(null);
  });
  document.addEventListener('shopify:section:deselect', e => {
    if (e.target.querySelector('#about')) closeAbout(false);
  });
})();
