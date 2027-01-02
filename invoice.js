// Professional dynamic invoice renderer for ملك الاسكرينات
(() => {
  const W = 1024, NAVY = '#09265f', BLUE = '#0d55bd', INK = '#102b60';
  const bg = new Image(); bg.src = 'invoice-bg.jpg';
  const logo = new Image(); logo.src = 'logo-transparent.png';
  const footerArt = new Image(); footerArt.src = 'invoice-footer.png';
  const font = (s, weight = 800) => `${weight} ${s}px Cairo, "Noto Sans Arabic", Tahoma, sans-serif`;
  const money = n => `${(Math.round((Number(n) || 0) * 100) / 100).toLocaleString('en-US')} ج.م`;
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
  window.drawInvoice = async (items) => {
    if (!Array.isArray(items) || !items.length) throw new Error('No invoice items');
    await Promise.all([bg.decode(), logo.decode(), footerArt.decode(), document.fonts.ready]);
    const first = items[0], date = new Date(first.date || Date.now());
    const tableY = 726, tableHeadH = 82;
    const cMeasure = document.createElement('canvas').getContext('2d');
    const itemRows = items.map((it) => {
      const name = String(it.name || 'صنف');
      const lines = wrapText(cMeasure, name, 250, 23);
      const rowH = Math.max(120, lines.length * 29 + 18);
      return { it, lines, rowH };
    });
    const totalsY = tableY + tableHeadH + itemRows.reduce((sum, row) => sum + row.rowH, 0) + 28;
    const hasDiscountForHeight = items.reduce((sum, it) => sum + (Number(it.discount) || 0), 0) > 0.009;
    const totalPlaqueYForHeight = totalsY + (hasDiscountForHeight ? 166 : 0);
    // Keep normal invoices at 1024×1536; extend only when real content needs it.
    const H = Math.max(1536, totalPlaqueYForHeight + 484);
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const c = cv.getContext('2d');
    // Keep the original top and bottom artwork intact. For longer invoices,
    // extend only the narrow side rails; never stretch the central artwork or frame.
    if (H === 1536) {
      c.drawImage(bg, 0, 0, W, H);
    } else {
      c.drawImage(bg, 0, 0, W, 320, 0, 0, W, 320);
      const middleH = H - 640;
      const fill = c.createLinearGradient(0, 320, 0, H - 320);
      fill.addColorStop(0, '#eef5ff');
      fill.addColorStop(.48, '#ffffff');
      fill.addColorStop(1, '#edf4ff');
      c.fillStyle = fill;
      c.fillRect(0, 320, W, middleH);
      // Preserve the decorative side edges and vertical border without distorting the center.
      c.drawImage(bg, 0, 320, 82, 896, 0, 320, 82, middleH);
      c.drawImage(bg, 942, 320, 82, 896, 942, 320, 82, middleH);
      c.drawImage(bg, 0, 1216, W, 320, 0, H - 320, W, 320);
    }
    c.drawImage(logo, 267, 0, 490, 410);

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
    rounded(c, 344, 657, 336, 56, 28, 'rgba(255,255,255,.92)', '#8eafe5', 3);
    txt(c, `طريقة الدفع: ${payment}`, 512, 685, 25, NAVY);

    // RTL invoice table
    const x = 38, w = 948, cols = [x + w - 290, x + w - 470, x + w - 690, x + 105];
    const widths = [270, 160, 200, 180];
    const tableH = tableHeadH + itemRows.reduce((sum, row) => sum + row.rowH, 0);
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
      txt(c, vals[1].toLocaleString('en-US'), centers[1], y + rowH / 2, 31, INK);
      txt(c, vals[2].toLocaleString('en-US'), centers[2], y + rowH / 2, 31, INK);
      txt(c, vals[3].toLocaleString('en-US'), centers[3], y + rowH / 2, 31, INK);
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
      rounded(c, 42, totalsY, 940, 142, 24, 'rgba(240,246,255,.97)', '#b5cdf2', 3);
      c.fillStyle = 'rgba(207,224,250,.65)';
      c.beginPath(); c.roundRect(46, totalsY + 4, 390, 134, 20); c.fill();
      txt(c, 'الإجمالي قبل الخصم', 948, totalsY + 43, 29, NAVY, 'right');
      txt(c, money(subtotal), 240, totalsY + 43, 31, INK);
      txt(c, 'الخصم', 948, totalsY + 105, 29, '#147a46', 'right');
      txt(c, `- ${money(discount)}`, 240, totalsY + 105, 31, '#147a46');
      totalPlaqueY = totalsY + 166;
    } else {
      totalPlaqueY = totalsY;
    }
    const totalGrad = c.createLinearGradient(0, totalPlaqueY, 0, totalPlaqueY + 120);
    totalGrad.addColorStop(0, '#1264d4'); totalGrad.addColorStop(.48, '#07377f'); totalGrad.addColorStop(1, '#061a4a');
    rounded(c, 42, totalPlaqueY, 940, 120, 28, totalGrad, '#b7d4ff', 4);
    c.fillStyle = 'rgba(255,255,255,.92)'; c.fillRect(474, totalPlaqueY + 20, 3, 80);
    txt(c, 'الإجمالي المطلوب', 735, totalPlaqueY + 60, 46, '#fff');
    txt(c, money(total), 260, totalPlaqueY + 60, 46, '#fff');

    // Exact footer artwork sampled from the approved reference invoice.
    // It stays crisp and consistent on every generated invoice.
    const footerY = totalPlaqueY + 168;
    c.drawImage(footerArt, 72, footerY - 36, 908, 232);
    return cv;
  };
})();
