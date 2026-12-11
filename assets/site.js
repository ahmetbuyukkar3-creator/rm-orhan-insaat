/* RM Orhan İnşaat — kaydırma animasyonları. Kütüphane: yalnız Lenis (yumuşak kaydırma). Geri kalan elle yazıldı. */
(() => {
  'use strict';
  const $ = (s, k = document) => k.querySelector(s);
  const $$ = (s, k = document) => [...k.querySelectorAll(s)];
  const sik = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const yum = t => t * t * t * (t * (t * 6 - 15) + 10);          // çok yumuşak giriş-çıkış
  const az = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const dokun = matchMedia('(hover: none)').matches;
  const dar = () => innerWidth <= 900;
  const kok = document.documentElement;

  /* ---------- yumuşak kaydırma ---------- */
  let lenis = null;
  if (window.Lenis && !az) {
    lenis = new Lenis({ lerp: 0.075, wheelMultiplier: 0.85, smoothWheel: true });
    lenis.stop();
  }
  const kaydir = (y, sure = 1.6, egri) => {
    if (lenis) lenis.scrollTo(y, { duration: sure, easing: egri || (t => 1 - Math.pow(1 - t, 4)), force: true });
    else scrollTo({ top: y, behavior: az ? 'auto' : 'smooth' });
  };
  const atlaKaydir = y => { if (lenis) lenis.scrollTo(y, { immediate: true, force: true }); else scrollTo(0, y); };

  const isler = [];      // her karede çalışanlar: f(y, zaman)
  const olcumler = [];   // boyut değişince yeniden ölçülenler (sayfa sırasıyla)
  const olc = () => olcumler.forEach(f => f());

  /* ---------- başlıkları kelime kelime yükselt ---------- */
  $$('[data-yuksel]').forEach(el => {
    const yazi = el.textContent.trim();
    el.setAttribute('aria-label', yazi);
    el.textContent = '';
    yazi.split(/\s+/).forEach((k, i) => {
      const dis = document.createElement('span'); dis.className = 'yk'; dis.setAttribute('aria-hidden', 'true');
      const ic = document.createElement('span'); ic.style.setProperty('--i', i); ic.textContent = k;
      dis.appendChild(ic); el.append(dis, ' ');
    });
  });

  /* ---------- üst menü ---------- */
  const ust = $('[data-ust]'), koyu = $('[data-koyu]');
  let koyuAlt = 0, oncekiY = 0, acik = null, gizli = false;
  olcumler.push(() => { koyuAlt = koyu ? koyu.getBoundingClientRect().bottom + scrollY : 0; });
  if (ust) isler.push(y => {
    const a = y > koyuAlt - 76;
    if (a !== acik) { acik = a; ust.classList.toggle('acik', a); kok.classList.toggle('turda', !a); }
    const g = a && y > oncekiY + 1 && y > koyuAlt + 240 ? true : (y < oncekiY - 1 || !a ? false : gizli);
    if (g !== gizli) { gizli = g; ust.classList.toggle('gizli', g); }
    oncekiY = y;
  });
  const menuDugme = $('.ust-ac');
  if (menuDugme) menuDugme.addEventListener('click', () => {
    const ac = kok.classList.toggle('menu-acik');
    menuDugme.setAttribute('aria-expanded', ac);
    if (lenis) ac ? lenis.stop() : lenis.start();
  });

  /* ---------- sinematik tur (drone klipleri kaydırmayla oynar) ---------- */
  $$('[data-tur]').forEach(tur => {
    const pin = $('.tur-pin', tur), katlar = $$('.tur-kat', tur), N = katlar.length;
    const maskeler = katlar.map(k => $('.tur-maske', k)), resimler = katlar.map(k => $('img', k));
    const veri = katlar.map(k => ({ ad: k.dataset.ad, grup: k.dataset.grup, gecis: k.dataset.gecis || 'yuksel' }));
    const adEl = $('[data-tur-ad]', tur), noEl = $('[data-tur-no]', tur), grupEl = $('[data-tur-grup]', tur);
    const dugmeler = $$('[data-git]', tur), sekmeler = $$('.tur-sekme button', tur), listeler = $$('.tur-liste', tur);
    const kotKutu = $('.tur-kot', tur), kot = $('.tur-kot b', tur), kotYazi = $('.tur-kot b span', tur);
    const atla = $('.tur-atla', tur), atlaImg = atla ? $('img', atla) : null;
    const film = $('.tur-film', tur), fc = film ? film.getContext('2d', { alpha: false }) : null;
    let ustY = 0, yol = 1, H = innerHeight, kotH = 0;
    let x = 0, hedef = 0, aktif = -1, jeton = 0, atlaMesgul = false;
    let fx = 0, fy = 0, hx = 0, hy = 0, giris = 1, girisT = 0, sonKot = '';

    // klipler[k] = (k-1). duraktan k. durağa uçuş. Kareler arka planda yüklenir;
    // hazır olmayan (ya da telefonda) geçiş yumuşak silmeyle yapılır.
    // Dik ekranda (telefon) görüntünün yalnız ortası göründüğü için 9:16 kesilmiş hafif kare takımı (<ad>_d/) kullanılır.
    const klipAcik = !!fc && !az && 'createImageBitmap' in window;
    const dikEkran = innerWidth / innerHeight < 0.8;
    const ON = dokun ? 10 : 16, ARK = dokun ? 3 : 4, ISIT = dokun ? 8 : 12;
    const klipler = katlar.map(k => (klipAcik && +k.dataset.kare)
      ? { yol: dikEkran ? k.dataset.klip.replace(/\/$/, '_d/') : k.dataset.klip, n: +k.dataset.kare, blob: [], bit: [], is: [], tutulan: new Set(), alt: 1, ust: 0, hazir: false } : null);
    // Kareler sıkıştırılmış halde bellekte durur (blob). Çizilecek olanlar aşağıdaki "pencere" ile önceden açılır.
    // İki aşamada iner: önce her 3 kareden biri (uçuş birkaç saniyede oynatılabilir olur), sonra aradakiler.
    async function asamaYukle(k) {
      const liste = [];
      for (let i = 0; i < k.n; i++) if ((i % 3 === 0 || i === k.n - 1) === !k.asama) liste.push(i);
      let sira = 0;
      const isci = async () => {
        while (sira < liste.length) {
          const i = liste[sira++];
          try { const r = await fetch(k.yol + String(i + 1).padStart(4, '0') + '.webp'); if (r.ok) k.blob[i] = await r.blob(); }
          catch (e) { /* eksik kare yerine komşusu çizilir */ }
        }
      };
      await Promise.all(Array.from({ length: 12 }, isci));
      if (!k.asama) {
        k.hazir = liste.filter(i => k.blob[i]).length > liste.length * 0.9 && !!k.blob[0] && !!k.blob[k.n - 1];
        if (!k.hazir) { k.asama = 3; return; }        // klip gelmedi: bu geçiş yumuşak silmeyle kalır
      }
      k.asama = (k.asama || 0) + 1;
    }
    // Çizim anında kare açmak takılma yapar. Bu yüzden gidilen yönde 'on', geride 'ark' kare önceden açılıp
    // (ImageBitmap) hazır bekletilir; aralığın dışına düşenler bırakılır, bellek sabit kalır.
    // Aynı anda en çok AC_SINIR kare açılır (fazlası işlemciyi ve belleği boğar); sıra her karede yeniden,
    // o anki konuma en yakından başlanarak kurulur, böylece geride kalmış istekler hiç başlamaz.
    // Hızlı kaydırmada 'adim' büyür: her kare yerine 2-4 karede bir açılır (o hızda göz ayırt etmez).
    let acilan = 0;
    const AC_SINIR = dokun ? 3 : Math.max(3, Math.min(6, (navigator.hardwareConcurrency || 8) >> 1));
    function pencere(k, m, gidis, on, ark, adim = 1) {
      const a0 = Math.max(0, gidis > 0 ? m - ark : m - on), a1 = Math.min(k.n - 1, gidis > 0 ? m + on : m + ark);
      k.alt = a0 - 6; k.ust = a1 + 6;
      for (const i of k.tutulan) if (i < k.alt || i > k.ust) { k.bit[i].close(); k.bit[i] = null; k.tutulan.delete(i); }
      for (let d = 0; d <= on && acilan < AC_SINIR; d++) {
        for (const i of (d ? [m + gidis * d, m - gidis * d] : [m])) {
          if (i < a0 || i > a1 || k.bit[i] || k.is[i] || !k.blob[i] || acilan >= AC_SINIR) continue;
          if (adim > 1 && i % adim && i !== 0 && i !== k.n - 1) continue;
          k.is[i] = 1; acilan++;
          createImageBitmap(k.blob[i]).then(b => {
            k.is[i] = 0; acilan--;
            if (i >= k.alt && i <= k.ust && !k.bit[i]) { k.bit[i] = b; k.tutulan.add(i); } else b.close();
          }, () => { k.is[i] = 2; acilan--; });      // açılamayan kare bir daha denenmez, komşusu çizilir
        }
      }
    }
    function birak(k) { k.alt = 1; k.ust = 0; for (const i of k.tutulan) { k.bit[i].close(); k.bit[i] = null; } k.tutulan.clear(); }

    olcumler.push(() => {
      ustY = tur.getBoundingClientRect().top + scrollY; H = pin.offsetHeight;
      yol = Math.max(1, tur.offsetHeight - H); kotH = kotKutu ? kotKutu.offsetHeight : 0;
    });
    const yerY = k => ustY + (k === 0 ? 0 : ((k + 0.06) / N) * yol);

    // Yükleme sırası: ilk görsel (sayfayla gelir) → ilk uçuşun seyrek kareleri (açılış perdesi bunu bekler) →
    // öteki durak görselleri → uçuşlar. Her seferinde izleyicinin o an bulunduğu yere en yakın iş seçilir;
    // yakındaki uçuşun aradaki kareleri, uzaktaki uçuşun seyrek karelerinden önce gelir.
    let ilkUcusTamam = () => {};
    tur._ilkUcus = new Promise(r => { ilkUcusTamam = r; });
    const resimAl = async r => {
      if (r.dataset.src) { r.src = r.dataset.src; r.removeAttribute('data-src'); }
      try { await r.decode(); } catch (e) { /* yüklenemese de sıradakine geç */ }
    };
    const isBul = () => {
      let en = null, puan = 1e9;
      klipler.forEach((k, j) => { if (!k || k.asama >= 2) return; const u = Math.abs(j - 0.5 - x) + (k.asama ? 0.75 : 0); if (u < puan) { puan = u; en = k; } });
      return en;
    };
    (async () => {
      await resimAl(resimler[0]);
      const ilk = isBul(); if (ilk) await asamaYukle(ilk);
      ilkUcusTamam();
      for (const r of resimler.slice(1)) await resimAl(r);
      for (let k; (k = isBul());) await asamaYukle(k);
    })();

    function sec(k) {
      const once = aktif; aktif = k;
      const g = veri[k].grup;
      dugmeler.forEach(d => d.classList.toggle('secili', +d.dataset.git === k));
      sekmeler.forEach(s => s.classList.toggle('secili', s.dataset.grup === g));
      listeler.forEach(l => { l.hidden = l.dataset.grup !== g; });
      if (dar()) { const d = dugmeler.find(b => +b.dataset.git === k); if (d) d.closest('.tur-liste').scrollTo({ left: d.parentElement.offsetLeft - 20, behavior: 'smooth' }); }
      if (noEl) noEl.textContent = String(k + 1).padStart(2, '0');
      if (grupEl) grupEl.textContent = g === 'dis' ? 'Dış mekân' : 'İç mekân';
      tur.classList.toggle('basladi', k > 0);
      const j = ++jeton, yon = k > once ? 1 : -1;
      if (once < 0 || az) { adEl.textContent = veri[k].ad; return; }
      adEl.animate([{ transform: 'translate3d(0,0,0)' }, { transform: `translate3d(0,${-108 * yon}%,0)` }],
        { duration: 340, easing: 'cubic-bezier(.7,0,.84,0)', fill: 'forwards' }).onfinish = () => {
        if (j !== jeton) return;
        adEl.textContent = veri[k].ad;
        adEl.animate([{ transform: `translate3d(0,${108 * yon}%,0)` }, { transform: 'translate3d(0,0,0)' }],
          { duration: 1100, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'forwards' });
      };
    }

    function git(k) {
      const y = yerY(k);
      if (k === aktif) return;
      if (Math.abs(k - aktif) <= 1 || az || !atla) {
        const i = Math.min(k, aktif), ucus = klipler[i + 1], y0 = scrollY;
        if (ucus && ucus.hazir && Math.abs(y - y0) > 2) {
          // menüden seçilince uçuş kendi temposunda oynar: kaydırma, klibin oynadığı aralıkta sabit hızla ilerler
          const sA = (ustY + ((i + 0.12) / N) * yol - y0) / (y - y0), sB = (ustY + ((i + 0.94) / N) * yol - y0) / (y - y0);
          const sa = sik(Math.min(sA, sB)), sb = sik(Math.max(sA, sB)), a = 0.05, b = 0.95;
          kaydir(y, 4.6, q => q < a ? sa * q / a : q < b ? sa + (sb - sa) * (q - a) / (b - a) : sb + (1 - sb) * (q - b) / (1 - b));
        } else kaydir(y, 2.1);
        return;
      }
      // uzak durağa doğrudan, yumuşak bir erimeyle geç (aradaki uçuşlar hızla akıp gitmesin)
      if (atlaMesgul) return; atlaMesgul = true;
      const hedefResim = resimler[k];
      atlaImg.src = hedefResim.dataset.src || hedefResim.currentSrc || hedefResim.src;
      sec(k);
      const basla = () => atla.animate([{ opacity: 0, transform: 'scale(1.1)' }, { opacity: 1, transform: 'scale(1.035)' }],
        { duration: 1250, easing: 'cubic-bezier(.45,0,.2,1)', fill: 'forwards' }).onfinish = () => {
        atlaKaydir(y);
        hedef = x = sik((y - ustY) / yol) * N;
        requestAnimationFrame(() => requestAnimationFrame(() => {
          atla.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 700, easing: 'ease', fill: 'forwards' }).onfinish = () => { atlaMesgul = false; };
        }));
      };
      (atlaImg.decode ? atlaImg.decode().catch(() => {}) : Promise.resolve()).then(basla);
    }
    dugmeler.forEach(d => d.addEventListener('click', () => git(+d.dataset.git)));
    sekmeler.forEach(s => s.addEventListener('click', () => git(veri.findIndex(v => v.grup === s.dataset.grup))));

    if (!dokun) pin.addEventListener('pointermove', e => {
      fx = (e.clientX / innerWidth - 0.5) * -0.9; fy = (e.clientY / innerHeight - 0.5) * -0.7;
    });

    // klibin o anki karesini çiz; iki kare arasını harmanla (kare atlaması görünmesin)
    // Hareket varken harman akıcılık verir; durunca en yakın TEK kareye usulca oturur (çift görüntü kalmasın).
    let sonKlip = null, sonAnahtar = -1, sonP = -1, kay = 0, gidis = 1, hiz = 0;
    function filmCiz(k, t, dt) {
      const p0 = t * (k.n - 1);
      const hareketli = k !== sonKlip || Math.abs(p0 - sonP) > dt * 0.0005;
      if (k === sonKlip && p0 !== sonP) gidis = p0 > sonP ? 1 : -1;
      hiz += ((k === sonKlip ? Math.abs(p0 - sonP) / Math.max(dt, 1) * 1000 : 0) - hiz) * (1 - Math.exp(-dt * 0.012));   // kare/sn
      sonP = p0;
      const hedefKay = hareketli ? 0 : Math.round(p0) - p0;
      kay += (hedefKay - kay) * (1 - Math.exp(-dt * (hareketli ? 0.03 : 0.011)));
      if (Math.abs(hedefKay - kay) < 0.012) kay = hedefKay;
      const p = Math.min(Math.max(p0 + kay, 0), k.n - 1), a = Math.min(Math.floor(p), k.n - 1);
      const adim = hiz > 170 ? 4 : hiz > 110 ? 3 : hiz > 64 ? 2 : 1;
      pencere(k, a, gidis, ON * adim, ARK, adim);
      // p'nin altındaki (lo) ve üstündeki (hi) en yakın açık kareler. Arada eksik varsa (klibin aradaki kareleri
      // henüz inmemiş ya da hızlı kaydırma) hareket sırasında ikisi harmanlanır; dururken en yakın tek kare çizilir.
      let lo = -1, hi = -1;
      for (let d = 0; d < 30 && lo < 0; d++) if (k.bit[a - d]) lo = a - d;
      for (let d = 1; d < 30 && hi < 0; d++) if (k.bit[a + d]) hi = a + d;
      if (lo < 0 && hi < 0) return k === sonKlip;     // henüz açılmış kare yok: (varsa) son çizilen kalır
      let A, B = null, alfa = 0;
      if (lo >= 0 && hi >= 0 && (hi - lo === 1 || (hareketli && hi - lo <= 4))) { A = k.bit[lo]; alfa = (p - lo) / (hi - lo); if (alfa > 0.05) B = k.bit[hi]; }
      else A = k.bit[(hi < 0 || (lo >= 0 && p - lo <= hi - p)) ? lo : hi];
      const anahtar = lo + '_' + hi + '_' + (B ? Math.round(alfa * 40) : (A === k.bit[lo] ? 'a' : 'b'));
      if (k === sonKlip && anahtar === sonAnahtar) return true;
      sonKlip = k; sonAnahtar = anahtar;
      if (film.width !== A.width || film.height !== A.height) { film.width = A.width; film.height = A.height; }
      fc.globalAlpha = 1; fc.drawImage(A, 0, 0);
      if (B) { fc.globalAlpha = Math.min(1, alfa); fc.drawImage(B, 0, 0); }
      return true;
    }

    function ciz(zaman, dt) {
      x += (hedef - x) * (1 - Math.exp(-dt * 0.0083));
      if (Math.abs(hedef - x) < 0.0003) x = hedef;
      const i = Math.min(Math.floor(x), N - 1), f = x - i, son = i === N - 1;
      const klip = son ? null : klipler[i + 1], klipli = !!(klip && klip.hazir);
      const u = son ? 0 : klipli ? sik((f - 0.12) / 0.82) : sik((f - 0.52) / 0.48);
      const t = klipli ? u * u * (3 - 2 * u) : yum(u);
      // hiç durmayan çok hafif kamera hareketi + fare ile derinlik
      const dx = az ? 0 : Math.sin(zaman * 0.00019) * 0.42;
      const nefes = az ? 0 : (Math.sin(zaman * 0.00015) + 1) * 0.006;
      const yk = 1 - Math.exp(-dt * 0.0031); hx += (fx - hx) * yk; hy += (fy - hy) * yk;
      if (giris > 0 && girisT) giris = 1 - yum(sik((zaman - girisT) / 2600));
      const X = (dx + hx).toFixed(3), sabit = 1.035 + nefes + 0.13 * giris;
      for (let k = 0; k < N; k++) {
        const canli = klipli ? ((k === i && t < 0.5) || (k === i + 1 && t >= 0.5)) : (k === i || (k === i + 1 && t > 0));
        if (canli !== katlar[k]._c) { katlar[k]._c = canli; katlar[k].classList.toggle('canli', canli); }
        if (!canli) continue;
        const m = maskeler[k].style, r = resimler[k].style, o = katlar[k].style;
        if (klipli) {                       // durak görseli, klibin ilk/son karesiyle birebir aynı kadrajda bekler
          m.transform = 'translate3d(0,-33.3333%,0)';
          r.transform = `translate3d(${X}%,${(50 + hy).toFixed(3)}%,0) scale(${sabit.toFixed(4)})`;
          o.opacity = 1;
        } else if (k === i) {
          const dal = !son && veri[i + 1].gecis === 'gir';
          const itme = (!son && klipler[i + 1]) ? 0 : 0.07 * f;     // klipli durakta itme yok: kadraj kliple örtüşsün
          const s = sabit + itme + (dal ? 0.2 * t * t : 0);
          m.transform = 'translate3d(0,-33.3333%,0)';
          r.transform = `translate3d(${X}%,${(50 - (dal ? 0 : 3.4 * t) + hy).toFixed(3)}%,0) scale(${s.toFixed(4)})`;
          o.opacity = 1;
        } else if (veri[k].gecis === 'gir') {
          m.transform = 'translate3d(0,-33.3333%,0)';
          r.transform = `translate3d(${X}%,${(50 + hy).toFixed(3)}%,0) scale(${(1.035 + nefes + 0.15 * (1 - t)).toFixed(4)})`;
          o.opacity = t.toFixed(4);
        } else {
          m.transform = `translate3d(0,${(66.6667 - 100 * t).toFixed(4)}%,0)`;
          r.transform = `translate3d(${X}%,${(-(1 - 1.5 * t) * 100 + hy).toFixed(4)}%,0) scale(${(1.035 + nefes + 0.07 * (1 - t)).toFixed(4)})`;
          o.opacity = 1;
        }
      }
      if (film) {
        let g = klipli ? Math.min(1, t / 0.035, (1 - t) / 0.035) : 0;      // uçlarda durak görseline eriyerek bağlan
        if (g > 0) {
          if (filmCiz(klip, t, dt)) film.style.transform = `translate3d(${X}%,${hy.toFixed(3)}%,0) scale(${sabit.toFixed(4)})`;
          else g = 0;
        } else if (klipli) pencere(klip, t <= 0 ? 0 : klip.n - 1, t <= 0 ? 1 : -1, ISIT, 0);   // durakta: uçuşun bu ucu hazır beklesin
        if (klipAcik) {                     // komşu uçuşların duran uçlarını hazır tut, uzaktakileri bırak
          const onceki = (f < 0.2 && klipler[i] && klipler[i].hazir) ? klipler[i] : null;
          const sonraki = (f > 0.85 && i + 2 < N && klipler[i + 2] && klipler[i + 2].hazir) ? klipler[i + 2] : null;
          if (onceki) pencere(onceki, onceki.n - 1, -1, ISIT, 0);
          if (sonraki) pencere(sonraki, 0, 1, ISIT, 0);
          for (const k of klipler) if (k && k.tutulan.size && k !== klip && k !== onceki && k !== sonraki) birak(k);
        }
        if (g !== film._g) { film._g = g; film.style.opacity = g.toFixed(3); }
      }
      if (!atlaMesgul) { const yeni = (!son && t > 0.5) ? i + 1 : i; if (yeni !== aktif) sec(yeni); }
      if (kot) {
        const p = sik(x / N);
        kot.style.transform = `translate3d(0,${(-p * kotH).toFixed(1)}px,0)`;
        const yazi = '+' + (p * 12.4).toFixed(2).padStart(5, '0');
        if (yazi !== sonKot) { sonKot = yazi; kotYazi.textContent = yazi; }
      }
      return { i, t, son, klipli };
    }

    // durulunca en yakın durağa usulca otur (yalnız fareli cihazda). Uçuşun ortasında durmak serbest.
    let sonHareket = 0, oncekiYer = -1, oturdu = true;
    isler.push((y, zaman, dt) => {
      if (y < ustY - H * 1.3 || y > ustY + yol + H * 1.3) return;
      hedef = Math.min(sik((y - ustY) / yol) * N, N - 0.0001);
      const d = ciz(zaman, dt);
      if (Math.abs(y - oncekiYer) > 0.4) { sonHareket = zaman; oturdu = false; }
      oncekiYer = y;
      if (!dokun && !oturdu && !atlaMesgul && zaman - sonHareket > 260 && y > ustY && y < ustY + yol) {
        oturdu = true;
        if (d.son || d.t <= 0 || d.t >= 1) return;
        if (d.klipli) { if (d.t < 0.07) kaydir(yerY(d.i), 1.2); else if (d.t > 0.93) kaydir(yerY(d.i + 1), 1.2); }
        else kaydir(d.t < 0.5 ? yerY(d.i) : yerY(d.i + 1), 1.25);
      }
    });
    tur._basla = () => { girisT = performance.now(); };
    tur._klip = klipler;                 // sınama için: hangi uçuş hazır
  });

  /* ---------- kaydırınca kelime kelime yanan yazı ---------- */
  $$('[data-isik]').forEach(el => {
    const ks = el.textContent.trim().split(/\s+/); el.textContent = '';
    const sp = ks.map(k => { const s = document.createElement('span'); s.textContent = k; el.append(s, ' '); return s; });
    let sonN = -1;
    isler.push(() => {
      const r = el.getBoundingClientRect();
      if (r.bottom < -200 || r.top > innerHeight + 200) return;
      const n = Math.round(sik((innerHeight * 0.88 - r.top) / (r.height + innerHeight * 0.4)) * sp.length);
      if (n === sonN) return; sonN = n;
      sp.forEach((s, i) => s.classList.toggle('yan', i < n));
    });
  });

  /* ---------- derinlikli görseller ---------- */
  const kaylar = $$('[data-kay]').map(el => ({ el, hiz: +el.dataset.kay || 0.15, img: el.firstElementChild }));
  if (kaylar.length && !az) isler.push(() => {
    for (const k of kaylar) {
      const r = k.el.getBoundingClientRect();
      if (r.bottom < -80 || r.top > innerHeight + 80) continue;
      const m = sik((r.top + r.height / 2 - innerHeight / 2) / innerHeight, -1.2, 1.2);
      k.img.style.transform = `translate3d(0,${(-m * k.hiz * 100).toFixed(3)}%,0) scale(${(1 + k.hiz * 2.5).toFixed(3)})`;
    }
  });

  /* ---------- sabit görselli proje katmanları ---------- */
  $$('.katman').forEach(k => {
    const res = $$('.katman-cerceve img', k), no = $('[data-katman-no]', k);
    const g = new IntersectionObserver(es => es.forEach(e => {
      if (!e.isIntersecting) return;
      const i = +e.target.dataset.katman;
      res.forEach((r, j) => r.classList.toggle('secili', j === i));
      if (no) no.textContent = '0' + (i + 1);
    }), { rootMargin: '-48% 0px -48% 0px' });
    $$('[data-katman]', k).forEach(m => g.observe(m));
  });

  /* ---------- yatay galeri ---------- */
  $$('[data-yatay]').forEach(kutu => {
    const ray = $('.yatay-ray', kutu), cubuk = $('.yatay-cubuk i', kutu);
    let ustY = 0, yol = 0, x = 0;
    olcumler.push(() => {
      if (dar()) { kutu.style.height = ''; ray.style.transform = ''; yol = 0; return; }
      yol = Math.max(0, ray.scrollWidth - innerWidth);
      kutu.style.height = (innerHeight + yol) + 'px';
      ustY = kutu.getBoundingClientRect().top + scrollY;
    });
    isler.push((y, zaman, dt) => {
      if (!yol || y < ustY - innerHeight || y > ustY + yol + innerHeight) return;
      const h = sik((y - ustY) / yol) * yol;
      x += (h - x) * (1 - Math.exp(-dt * 0.0077)); if (Math.abs(h - x) < 0.05) x = h;
      ray.style.transform = `translate3d(${(-x).toFixed(2)}px,0,0)`;
      if (cubuk) cubuk.style.transform = `scaleX(${(x / yol).toFixed(4)})`;
    });
  });

  /* ---------- fareyi izleyen alan görseli ---------- */
  if (!dokun) $$('.alan-liste li').forEach(li => li.addEventListener('pointermove', e => {
    li.style.setProperty('--x', (e.clientX - li.getBoundingClientRect().left) + 'px');
  }));

  /* ---------- kaydırmayla dolan çizgi ---------- */
  const dolumlar = $$('[data-dolum]');
  if (dolumlar.length) isler.push(() => {
    for (const el of dolumlar) {
      const r = el.getBoundingClientRect();
      if (r.bottom < -100 || r.top > innerHeight + 100) continue;
      el.style.setProperty('--d', sik((innerHeight * 0.86 - r.top) / (innerHeight * 0.55)).toFixed(4));
    }
  });

  /* ---------- sayaçlar ---------- */
  const sayGozcu = new IntersectionObserver(es => es.forEach(e => {
    if (!e.isIntersecting) return; sayGozcu.unobserve(e.target);
    const el = e.target, son = +el.dataset.say, ek = el.dataset.ek || '', t0 = performance.now();
    if (az) { el.textContent = son + ek; return; }
    (function adim(t) {
      const p = sik((t - t0) / 1900), v = Math.round(son * (1 - Math.pow(1 - p, 4)));
      el.textContent = v + ek; if (p < 1) requestAnimationFrame(adim);
    })(t0);
  }), { threshold: 0.6 });

  /* ---------- büyük görsel penceresi ---------- */
  const buyukler = $$('[data-buyuk]');
  if (buyukler.length) {
    const kutu = document.createElement('div'); kutu.className = 'isiklik'; kutu.setAttribute('role', 'dialog'); kutu.setAttribute('aria-label', 'Görsel');
    kutu.innerHTML = '<button class="isiklik-kapat">Kapat</button><button class="isiklik-once" aria-label="Önceki">←</button><img alt=""><button class="isiklik-sonra" aria-label="Sonraki">→</button><p class="isiklik-no"></p>';
    document.body.appendChild(kutu);
    const img = $('img', kutu), no = $('.isiklik-no', kutu); let sira = 0;
    const goster = i => {
      sira = (i + buyukler.length) % buyukler.length; img.style.opacity = 0;
      const yeni = new Image(); yeni.src = buyukler[sira].dataset.buyuk;
      const koy = () => { img.src = yeni.src; img.alt = buyukler[sira].dataset.ad || ''; img.style.opacity = 1; };
      yeni.decode ? yeni.decode().then(koy, koy) : (yeni.onload = koy);
      no.textContent = `${String(sira + 1).padStart(2, '0')} / ${buyukler.length}` + (buyukler[sira].dataset.ad ? ' · ' + buyukler[sira].dataset.ad : '');
    };
    const kapat = () => { kutu.classList.remove('acik'); if (lenis) lenis.start(); };
    buyukler.forEach((b, i) => b.addEventListener('click', () => { goster(i); kutu.classList.add('acik'); if (lenis) lenis.stop(); }));
    $('.isiklik-kapat', kutu).addEventListener('click', kapat);
    $('.isiklik-once', kutu).addEventListener('click', () => goster(sira - 1));
    $('.isiklik-sonra', kutu).addEventListener('click', () => goster(sira + 1));
    kutu.addEventListener('click', e => { if (e.target === kutu) kapat(); });
    addEventListener('keydown', e => {
      if (!kutu.classList.contains('acik')) return;
      if (e.key === 'Escape') kapat(); if (e.key === 'ArrowLeft') goster(sira - 1); if (e.key === 'ArrowRight') goster(sira + 1);
    });
  }

  /* ---------- sık sorulanlar ---------- */
  $$('.sss-soru').forEach(b => b.addEventListener('click', () => {
    const m = b.parentElement, ac = !m.classList.contains('acik');
    $$('.sss-madde.acik').forEach(d => { d.classList.remove('acik'); $('.sss-soru', d).setAttribute('aria-expanded', 'false'); });
    m.classList.toggle('acik', ac); b.setAttribute('aria-expanded', ac);
  }));

  /* ---------- proje süzgeci ---------- */
  $$('[data-suz]').forEach(c => c.addEventListener('click', () => {
    $$('[data-suz]').forEach(d => d.classList.toggle('secili', d === c));
    const s = c.dataset.suz;
    $$('[data-etiketler]').forEach(k => { k.hidden = s !== 'hepsi' && !k.dataset.etiketler.split(' ').includes(s); });
  }));

  /* ---------- iletişim formu: mesajı WhatsApp'a hazır açar ---------- */
  $$('[data-wa-form]').forEach(f => f.addEventListener('submit', e => {
    e.preventDefault();
    const v = new FormData(f), sat = ['Merhaba, RM Orhan İnşaat ile bir proje hakkında görüşmek istiyorum.'];
    [['ad', 'Ad Soyad'], ['tur', 'Yapı türü'], ['konum', 'Konum'], ['takvim', 'Hedeflenen takvim'], ['not', 'Not']].forEach(([k, a]) => { if (v.get(k)) sat.push(`${a}: ${v.get(k)}`); });
    window.open('https://wa.me/905373826595?text=' + encodeURIComponent(sat.join('\n')), '_blank', 'noopener');
  }));

  /* ---------- sayfalar arası yumuşak geçiş ---------- */
  document.addEventListener('click', e => {
    const a = e.target.closest('a[href]'); if (!a) return;
    const u = new URL(a.href, location.href);
    if (u.origin !== location.origin || a.target || e.metaKey || e.ctrlKey || e.shiftKey) return;
    if (u.pathname === location.pathname) {
      if (u.hash) { const h = document.getElementById(u.hash.slice(1)); if (h) { e.preventDefault(); kaydir(h.getBoundingClientRect().top + scrollY - 20); } }
      return;
    }
    e.preventDefault(); kok.classList.remove('menu-acik'); kok.classList.add('cikis');
    setTimeout(() => { location.href = a.href; }, 560);
  });
  addEventListener('pageshow', e => { if (e.persisted) kok.classList.remove('cikis'); });

  /* ---------- görünür olunca aç ---------- */
  const gozcu = new IntersectionObserver(es => es.forEach(e => {
    if (e.isIntersecting) { e.target.classList.add('gor'); gozcu.unobserve(e.target); }
  }), { rootMargin: '0px 0px -10% 0px', threshold: 0.06 });

  /* ---------- açılış ---------- */
  setTimeout(() => { if (!kok.classList.contains('hazir')) hazir(); }, 8500);   // sekme arka planda açılsa bile takılmasın
  function hazir() {
    if (kok.classList.contains('hazir')) return;
    kok.classList.add('hazir');
    const y = $('[data-yukle]'); if (y) y.classList.add('bitti');
    if (lenis) lenis.start();
    $$('[data-tur]').forEach(t => t._basla && t._basla());
    $$('[data-ac],[data-yuksel],[data-perde]').forEach(el => gozcu.observe(el));
    $$('[data-say]').forEach(el => sayGozcu.observe(el));
    olc();
  }
  (function acilis() {
    const y = $('[data-yukle]'), ilk = $('[data-ilk]');
    if (!y) { hazir(); return; }
    const no = $('[data-yukle-no]'), cizgi = $('.yukle-cizgi i');
    const t0 = performance.now(), enAz = y.dataset.yukle === 'uzun' ? 1500 : 450;
    let p = 0, tamam = false;
    const bekle = !ilk ? Promise.resolve() : (ilk.complete ? Promise.resolve() : new Promise(r => { ilk.addEventListener('load', r, { once: true }); ilk.addEventListener('error', r, { once: true }); }))
      .then(() => ilk.decode ? ilk.decode().catch(() => {}) : 0);
    const ucus = Promise.all($$('[data-tur]').map(t => t._ilkUcus || 0));      // ilk drone uçuşu oynatılabilir olsun
    Promise.race([Promise.all([bekle, document.fonts ? document.fonts.ready : 0, ucus]), new Promise(r => setTimeout(r, 6000))]).then(() => { tamam = true; });
    (function say() {
      const gecen = performance.now() - t0, h = tamam && gecen > enAz ? 100 : Math.min(90, gecen / enAz * 72);
      p += (h - p) * 0.085; if (h === 100 && p > 99.3) p = 100;
      if (no) no.textContent = String(Math.round(p)).padStart(2, '0');
      if (cizgi) cizgi.style.transform = `scaleX(${(p / 100).toFixed(4)})`;
      if (p >= 100) { setTimeout(hazir, 220); return; }
      requestAnimationFrame(say);
    })();
  })();

  /* ---------- ölçüm ve kare döngüsü ---------- */
  let olcZ = 0;
  const olcGec = () => { clearTimeout(olcZ); olcZ = setTimeout(olc, 120); };
  addEventListener('resize', olcGec);
  addEventListener('load', olc);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(olc);
  if (window.ResizeObserver) new ResizeObserver(olcGec).observe(document.body);
  olc();
  let sonT = performance.now();
  (function kare(t) {
    const dt = Math.min(50, Math.max(1, t - sonT)); sonT = t;
    if (lenis) lenis.raf(t);
    const y = window.scrollY;
    for (const f of isler) f(y, t, dt);
    requestAnimationFrame(kare);
  })(performance.now());
})();
