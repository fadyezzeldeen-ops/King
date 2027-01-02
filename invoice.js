// Professional dynamic invoice renderer for ملك الاسكرينات
// التصميم ثابت (الخلفية + اللوجو + التذييل + توزيع العناصر). اللي بيتغير هو البيانات بس.
(() => {
  const W = 1024, NAVY = '#09265f', BLUE = '#0d55bd', INK = '#102b60';
  // صور الفاتورة المطلوبة: الخلفية واللوجو والتذييل.
  const SRC = { bg: 'invoice-bg.jpg', logo: 'logo-transparent.png', footer: 'invoice-footer.png' };
  const font = (s, weight = 800) => `${weight} ${s}px Cairo, "Noto Sans Arabic", Tahoma, sans-serif`;
  const money = n => `${(Math.round((Number(n) || 0) * 100) / 100).toLocaleString('en-US')} ج.م`;
  const wait = ms => new Promise(r => setTimeout(r, ms));

  // ---------------------------------------------------------------- تحميل الصور
  // كل صورة بتتحمل مرة واحدة وتفضل في الذاكرة. لو التحميل فشل (نت مقطوع / كاش
  // لسه ما اتحفظش) بنعيد المحاولة بدل ما الفاتورة تفشل كلها.
  const loadedImages = new Map();   // src -> HTMLImageElement
  const pendingImages = new Map();  // src -> Promise

  function loadOnce(src) {
    return new Promise((resolve) => {
      const img = new Image();
      let settled = false;
      const done = (value) => { if (!settled) { settled = true; resolve(value); } };
      img.decoding = 'async';
      img.onload = () => done(img.naturalWidth ? img : null);
      img.onerror = () => done(null);
      // طلب معلّق (نت بطيء أو مقطوع) مينفعش يوقف الفاتورة للأبد.
      setTimeout(() => done(img.naturalWidth ? img : null), 8000);
      img.src = src;
    });
  }

  function getImage(key) {
    const src = SRC[key];
    if (!src) return Promise.resolve(null);
    if (loadedImages.has(src)) return Promise.resolve(loadedImages.get(src));
    if (pendingImages.has(src)) return pendingImages.get(src);
    const job = (async () => {
      for (let attempt = 0; attempt < 3; attempt++) {
        const url = attempt ? `${src}${src.includes('?') ? '&' : '?'}retry=${attempt}` : src;
        const img = await loadOnce(url);
        if (img) { loadedImages.set(src, img); pendingImages.delete(src); return img; }
        await wait(180 * (attempt + 1));
      }
      pendingImages.delete(src);
      try { console.warn('[invoice] تعذّر تحميل الصورة:', src); } catch (e) {}
      return null;
    })();
    pendingImages.set(src, job);
    return job;
  }

  // الخط لازم يكون جاهز قبل الرسم، لكن لو تحميله اتأخر (أوفلاين مثلاً) بنكمل
  // بخط النظام بدل ما نستنى بلا نهاية.
  function fontsReady(ms = 2500) {
    const ready = (document.fonts && document.fonts.ready) ? document.fonts.ready.catch(() => {}) : Promise.resolve();
    return Promise.race([ready, wait(ms)]).catch(() => {});
  }

  // تسخين الصور بعد تحميل الصفحة: يخلي الفاتورة تشتغل أوفلاين حتى لو المستخدم
  // ما فتحش فاتورة قبل ما النت يقطع.
  function warmArtwork() {
    ['bg', 'logo', 'footer'].forEach(getImage);
  }
  if (document.readyState === 'complete') setTimeout(warmArtwork, 1000);
  else window.addEventListener('load', () => setTimeout(warmArtwork, 1000));

  // ---------------------------------------------------------------- أدوات الرسم
  // Choose the paragraph direction from its first strong character. This keeps
  // Arabic-leading names RTL while Latin/digit-leading names remain LTR.
  function textDirection(value) {
    const s = String(value ?? '');
    for (const ch of s) {
      if (/[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/.test(ch)) return 'rtl';
      if (/[A-Za-z0-9]/.test(ch)) return 'ltr';
    }
    return 'rtl';
  }
  function txt(c, value, x, y, size, color = INK, align = 'center', weight = 800) {
    c.save(); c.font = font(size, weight); c.fillStyle = color; c.textAlign = align;
    c.textBaseline = 'middle'; c.direction = textDirection(value);
    c.fillText(String(value ?? ''), x, y, 880); c.restore();
  }
  function rounded(c, x, y, w, h, r, fill, stroke = '#b9cbed', sw = 2) {
    c.beginPath(); c.roundRect(x, y, w, h, r); c.fillStyle = fill; c.fill();
    if (stroke) { c.lineWidth = sw; c.strokeStyle = stroke; c.stroke(); }
  }
  function plaque(c, x, y, w, h, text, size = 40) {
    const g = c.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, '#1264d4'); g.addColorStop(.48, '#07377f'); g.addColorStop(1, '#061a4a');
    rounded(c, x, y, w, h, 28, g, '#b7d4ff', 4);
    c.save(); c.shadowColor = 'rgba(0,50,130,.24)'; c.shadowBlur = 12; c.shadowOffsetY = 5;
    txt(c, text, x + w / 2, y + h / 2 + 1, size, '#fff'); c.restore();
  }
  function fitText(c, value, maxWidth, startSize, minSize = 22) {
    let size = startSize;
    c.direction = textDirection(value);
    c.font = font(size);
    while (size > minSize && c.measureText(String(value)).width > maxWidth) c.font = font(--size);
    return size;
  }
  // Wrap text without normalizing or deleting spaces between words.
  // Long unbroken model codes are split only when the available width requires it.
  function wrapText(c, value, maxWidth, size = 23) {
    const text = String(value ?? '');
    c.direction = textDirection(text);
    c.font = font(size);
    const lines = [];
    let line = '';
    const appendLongToken = (token) => {
      let part = '';
      for (const ch of Array.from(token)) {
        const candidate = part + ch;
        if (part && c.measureText(candidate).width > maxWidth) {
          if (line) { lines.push(line); line = ''; }
          lines.push(part);
          part = ch;
        } else {
          part = candidate;
        }
      }
      if (part) {
        if (line && c.measureText(line + part).width > maxWidth) {
          lines.push(line);
          line = part;
        } else {
          line += part;
        }
      }
    };
    // Keep whitespace tokens intact so intentional spaces are not collapsed.
    const tokens = text.match(/\s+|\S+/gu) || [''];
    for (const token of tokens) {
      if (/^\s+$/u.test(token)) {
        if (!line || c.measureText(line + token).width <= maxWidth) line += token;
        else { lines.push(line); line = token; }
        continue;
      }
      if (c.measureText(line + token).width <= maxWidth) line += token;
      else {
        if (line) { lines.push(line); line = ''; }
        appendLongToken(token);
      }
    }
    if (line || !lines.length) lines.push(line);
    return lines;
  }

  // ---------------------------------------------------------------- الرسم
  window.drawInvoice = async (items) => {
    if (!Array.isArray(items) || !items.length) throw new Error('No invoice items');
    // نستنى الخلفية واللوجو والتذييل والخط قبل أي رسم، عشان مفيش فاتورة ناقصة.
    const [bg, logo, footerArt] = await Promise.all([
      getImage('bg'), getImage('logo'), getImage('footer'), fontsReady()
    ]);
    const first = items[0], date = new Date(first.date || Date.now());
    const tableY = 726, tableHeadH = 82;
    const cMeasure = document.createElement('canvas').getContext('2d');
    const itemRows = items.map((it) => {
      const name = String(it.name || 'صنف');
      const lines = wrapText(cMeasure, name, 250, 23);
      const rowH = Math.max(120, lines.length * 29 + 18);
      return { it, lines, rowH };
    });
    const rowsH = itemRows.reduce((sum, row) => sum + row.rowH, 0);
    const totalsY = tableY + tableHeadH + rowsH + 28;
    const hasDiscountForHeight = items.reduce((sum, it) => sum + (Number(it.discount) || 0), 0) > 0.009;
    const totalPlaqueYForHeight = totalsY + (hasDiscountForHeight ? 166 : 0);
    // الفاتورة العادية 1024×1536 بالظبط. لو الأصناف أكتر من المساحة، الطول بيزيد
    // فقط (مفيش تمطيط ولا قص) وبنفس مسافة التذييل عن آخر الصورة في الحالتين.
    const H = Math.max(1536, totalPlaqueYForHeight + 580);
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const c = cv.getContext('2d');

    // الخلفية: في الحالة العادية بتترسم زي ما هي. في الفاتورة الطويلة بيتكرر
    // الجزء الأوسط الهادي من نفس الخلفية بنفس مقاسه (مرايا بالتبادل) عشان الزخارف
    // العلوية والسفلية تفضل بمقاسها الأصلي، والوصلات تبقى متصلة من غير خطوط.
    if (bg) {
      if (H === 1536) {
        c.drawImage(bg, 0, 0, W, H);
      } else {
        const topH = 320, bottomH = 320, srcY = 320, srcH = 896;
        const middleTop = topH, middleH = H - topH - bottomH;
        let y = middleTop, flip = false;
        while (y < middleTop + middleH) {
          const h = Math.min(srcH, middleTop + middleH - y);
          c.save();
          if (flip) {
            c.translate(0, y + h);
            c.scale(1, -1);
            c.drawImage(bg, 0, srcY + srcH - h, W, h, 0, 0, W, h);
          } else {
            c.drawImage(bg, 0, srcY, W, h, 0, y, W, h);
          }
          c.restore();
          y += h; flip = !flip;
        }
        c.drawImage(bg, 0, 0, W, topH, 0, 0, W, topH);
        c.drawImage(bg, 0, 1216, W, bottomH, 0, H - bottomH, W, bottomH);
      }
    } else {
      // بديل مؤقت لو الخلفية مش موجودة: نفس ألوان الإطار بدل فاتورة فاضية.
      const fill = c.createLinearGradient(0, 0, 0, H);
      fill.addColorStop(0, '#eef5ff'); fill.addColorStop(.5, '#ffffff'); fill.addColorStop(1, '#edf4ff');
      c.fillStyle = fill; c.fillRect(0, 0, W, H);
      c.strokeStyle = '#0b3f8f'; c.lineWidth = 3; c.strokeRect(9, 9, W - 18, H - 18);
    }
    if (logo) c.drawImage(logo, 267, 0, 490, 410);

    // Show the complete stored identifier (minus the decorative INV- prefix),
    // rather than only its 8-character random suffix.
    const invoiceNo = first.invoiceNo ? String(first.invoiceNo) : first.invoiceId
      ? String(first.invoiceId).replace(/^INV-/i, '')
      : date.getTime().toString(36).toUpperCase();
    const invoiceLabel = `فاتورة رقم # ${invoiceNo}`;
    plaque(c, 220, 390, 584, 82, invoiceLabel, fitText(c, invoiceLabel, 530, 40, 24));

    // Seller and name share one centered field; owner name is highlighted in gold.
    const seller = (!first.seller || first.seller === 'صاحب المحل') ? 'Fady' : String(first.seller);
    const pillX = 250, pillY = 470, pillW = 524, pillH = 66;
    const pg = c.createLinearGradient(0, pillY, 0, pillY + pillH);
    pg.addColorStop(0, '#104b9e'); pg.addColorStop(1, '#071d50');
    rounded(c, pillX, pillY, pillW, pillH, 32, pg, '#b8d2ff', 3);
    c.font = font(29); const labelW = c.measureText('البائع').width;
    c.font = font(33); const sellerW = c.measureText(seller).width;
    const totalW = labelW + 22 + sellerW, startX = (W - totalW) / 2;
    // Arabic RTL reading order: seller label on the right, seller name on the left.
    const gold = c.createLinearGradient(0, pillY + 10, 0, pillY + pillH - 8);
    gold.addColorStop(0, '#fff2b0'); gold.addColorStop(.5, '#f4c64e'); gold.addColorStop(1, '#c58a18');
    txt(c, seller, startX + sellerW / 2, pillY + pillH / 2, 33, seller === 'Fady' ? gold : '#fff');
    txt(c, 'البائع', startX + sellerW + 22 + labelW / 2, pillY + pillH / 2, 29, '#fff');

    const dateText = date.toLocaleDateString('en-GB');
    const timeText = date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    const infoY = 548, infoH = 102;
    rounded(c, 50, infoY, 430, infoH, 28, 'rgba(238,245,255,.96)', '#a8c4f2', 3);
    rounded(c, 544, infoY, 430, infoH, 28, 'rgba(238,245,255,.96)', '#a8c4f2', 3);
    txt(c, 'التاريخ', 760, infoY + 32, 27, NAVY);
    txt(c, dateText, 760, infoY + 73, 33, INK);
    txt(c, 'الوقت', 264, infoY + 32, 27, NAVY);
    txt(c, timeText, 264, infoY + 73, 33, INK);
    const payment = first.payment || 'كاش';
    const paymentText = `طريقة الدفع: ${payment}`;
    rounded(c, 344, 657, 336, 56, 28, 'rgba(255,255,255,.92)', '#8eafe5', 3);
    txt(c, paymentText, 512, 685, fitText(c, paymentText, 300, 25, 17), NAVY);

    // RTL invoice table
    const x = 38, w = 948, cols = [x + w - 290, x + w - 470, x + w - 690, x + 105];
    const widths = [270, 160, 200, 180];
    const tableH = tableHeadH + rowsH;
    rounded(c, x, tableY, w, tableH, 24, 'rgba(255,255,255,.94)', '#8eafe5', 3);
    const hg = c.createLinearGradient(0, tableY, 0, tableY + tableHeadH);
    hg.addColorStop(0, '#105ac1'); hg.addColorStop(1, '#062b70');
    c.save(); c.beginPath(); c.roundRect(x, tableY, w, tableHeadH, 22); c.fillStyle = hg; c.fill(); c.restore();
    const headers = ['الصنف', 'العدد', 'سعر القطعة', 'الإجمالي'];
    const centers = [x + w - 145, x + w - 380, x + w - 580, x + 129];
    headers.forEach((h, i) => txt(c, h, centers[i], tableY + 43, 27, '#fff'));
    let rowY = tableY + tableHeadH;
    itemRows.forEach(({ it, lines, rowH }, i) => {
      const y = rowY;
      if (i) { c.fillStyle = '#c4d5f2'; c.fillRect(x + 3, y, w - 6, 2); }
      const vals = [it.name || 'صنف', Number(it.qty) || 0, Number(it.salePrice) || 0, (Number(it.salePrice) || 0) * (Number(it.qty) || 0)];
      const nameSize = fitText(c, lines.reduce((longest, line) => c.measureText(line).width > c.measureText(longest).width ? line : longest, ''), 250, 23, 16);
      lines.forEach((line, k) => txt(c, line, centers[0], y + rowH / 2 + (k - (lines.length - 1) / 2) * 29, nameSize, INK));
      // الأرقام بتصغر لوحدها لو الرقم طويل، عشان ما تدخلش في العمود اللي جنبه.
      const qtyText = vals[1].toLocaleString('en-US');
      const priceText = vals[2].toLocaleString('en-US');
      const lineText = vals[3].toLocaleString('en-US');
      txt(c, qtyText, centers[1], y + rowH / 2, fitText(c, qtyText, 150, 31, 18), INK);
      txt(c, priceText, centers[2], y + rowH / 2, fitText(c, priceText, 190, 31, 18), INK);
      txt(c, lineText, centers[3], y + rowH / 2, fitText(c, lineText, 220, 31, 18), INK);
      rowY += rowH;
    });
    const lineXs = [x + w - 290, x + w - 470, x + w - 690];
    lineXs.forEach(lx => { c.fillStyle = '#9db9e8'; c.fillRect(lx, tableY + 4, 2, tableH - 8); });

    const subtotal = items.reduce((a, it) => a + (Number(it.salePrice) || 0) * (Number(it.qty) || 0), 0);
    const discount = items.reduce((a, it) => a + (Number(it.discount) || 0), 0);
    const total = items.reduce((a, it) => a + (Number(it.total) || 0), 0);
    // Keep the invoice clean for customers: show the breakdown only when
    // an actual discount was applied. Never print a zero-discount row.
    const hasDiscount = discount > 0.009;
    let totalPlaqueY;
    if (hasDiscount) {
      // خانة واحدة بعمودين: العناوين على اليمين والأرقام جنبها على الشمال،
      // من غير المستطيل الفاضي اللي كان في النص.
      rounded(c, 42, totalsY, 940, 142, 24, 'rgba(240,246,255,.97)', '#b5cdf2', 3);
      c.fillStyle = '#b5cdf2';
      c.fillRect(524, totalsY + 14, 2, 114);
      txt(c, 'الإجمالي قبل الخصم', 930, totalsY + 44, 29, NAVY, 'right');
      const subtotalText = money(subtotal), discountText = `- ${money(discount)}`;
      txt(c, subtotalText, 486, totalsY + 44, fitText(c, subtotalText, 380, 31, 20), INK, 'right');
      txt(c, 'الخصم', 930, totalsY + 106, 29, '#147a46', 'right');
      txt(c, discountText, 486, totalsY + 106, fitText(c, discountText, 380, 31, 20), '#147a46', 'right');
      totalPlaqueY = totalsY + 166;
    } else {
      totalPlaqueY = totalsY;
    }
    const totalGrad = c.createLinearGradient(0, totalPlaqueY, 0, totalPlaqueY + 120);
    totalGrad.addColorStop(0, '#1264d4'); totalGrad.addColorStop(.48, '#07377f'); totalGrad.addColorStop(1, '#061a4a');
    rounded(c, 42, totalPlaqueY, 940, 120, 28, totalGrad, '#b7d4ff', 4);
    c.fillStyle = 'rgba(255,255,255,.92)'; c.fillRect(474, totalPlaqueY + 20, 3, 80);
    const totalText = money(total);
    txt(c, 'الإجمالي المطلوب', 735, totalPlaqueY + 60, 46, '#fff');
    txt(c, totalText, 260, totalPlaqueY + 60, fitText(c, totalText, 400, 46, 24), '#fff');

    // Exact footer artwork sampled from the approved reference invoice.
    // It stays crisp and consistent on every generated invoice.
    const footerY = totalPlaqueY + 168;
    if (footerArt) {
      c.drawImage(footerArt, 72, footerY - 36, 908, 232);
    } else {
      // بديل لو التذييل مش موجود: نفس بيانات التواصل مكتوبة بدل ما تختفي.
      txt(c, 'ملك الاسكرينات — KING OF SCREEN', W / 2, footerY + 34, 34, NAVY);
      txt(c, '01096613570', W / 2, footerY + 92, 36, NAVY);
      txt(c, 'للتواصل والاستفسار', W / 2, footerY + 142, 24, NAVY);
    }
    return cv;
  };
})();
