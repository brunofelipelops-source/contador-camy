// Reconhece as telas da Foison Camy 2 pelos botões azul-claro, sem calibração.
// Usa só proporções entre os botões (tamanho, espaçamento, alinhamento), que
// mudam pouco com ângulo, distância, rotação e posição do celular.
//   Início (fim):       fileira de 3+ botões quase quadrados, próximos (Configurar, Teste, Repetir, Pendrive)
//   Confirmar (começo): 2 botões pequenos bem afastados (casinha e voltar), às vezes com a pílula Confirmar no meio
//   Cortando (meio):    2 pílulas largas, próximas (Pausa e Cancelar)
(function (root) {
  'use strict';

  function isBlue(r, g, b) {
    return b >= 95 && b - r >= 35 && g >= r - 5 && b >= g - 10;
  }

  function blobs(data, W, H) {
    const mask = new Uint8Array(W * H);
    for (let i = 0, p = 0; i < mask.length; i++, p += 4) mask[i] = isBlue(data[p], data[p + 1], data[p + 2]) ? 1 : 0;
    const m = mask;
    const lab = new Int32Array(W * H), out = [], stack = [];
    let id = 0;
    for (let s = 0; s < m.length; s++) {
      if (!m[s] || lab[s]) continue;
      id++; lab[s] = id; stack.push(s);
      let n = 0, sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0, x0 = W, y0 = H, x1 = 0, y1 = 0;
      while (stack.length) {
        const i = stack.pop(), x = i % W, y = (i / W) | 0;
        n++; sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        if (x > 0 && m[i - 1] && !lab[i - 1]) { lab[i - 1] = id; stack.push(i - 1); }
        if (x < W - 1 && m[i + 1] && !lab[i + 1]) { lab[i + 1] = id; stack.push(i + 1); }
        if (y > 0 && m[i - W] && !lab[i - W]) { lab[i - W] = id; stack.push(i - W); }
        if (y < H - 1 && m[i + W] && !lab[i + W]) { lab[i + W] = id; stack.push(i + W); }
      }
      const cx = sx / n, cy = sy / n;
      const a = sxx / n - cx * cx, b = sxy / n - cx * cy, c = syy / n - cy * cy;
      out.push({n, cx, cy, a, b, c, x0, y0, x1, y1, edge: x0 <= 1 || y0 <= 1 || x1 >= W - 2 || y1 >= H - 2});
    }
    return out;
  }

  // comprimento do blob ao longo da direção (ux, uy), como se fosse um retângulo cheio
  const lenAlong = (o, ux, uy) => Math.sqrt(12 * Math.max(0, o.a * ux * ux + 2 * o.b * ux * uy + o.c * uy * uy));
  const median = v => { const s = v.slice().sort((p, q) => p - q); return s[(s.length - 1) >> 1]; };

  function classify(data, W, H) {
    const all = blobs(data, W, H);
    const minA = W * H * 0.0012, maxA = W * H * 0.3;
    const cand = all.filter(o => o.n >= minA && o.n <= maxA && !o.edge);
    let best = null;
    // procura a maior "fileira": blobs de tamanho parecido, alinhados numa reta
    for (let i = 0; i < cand.length; i++) for (let j = i + 1; j < cand.length; j++) {
      const A = cand[i], B = cand[j], ratio = A.n / B.n;
      if (ratio > 2.6 || ratio < 1 / 2.6) continue;
      let ux = B.cx - A.cx, uy = B.cy - A.cy; const d = Math.hypot(ux, uy); if (d < 1) continue;
      ux /= d; uy /= d;
      const thick = (lenAlong(A, -uy, ux) + lenAlong(B, -uy, ux)) / 2;
      const ref = Math.sqrt(A.n * B.n);
      const g = cand.filter(o => o.n / ref < 2.6 && ref / o.n < 2.6 &&
        Math.abs((o.cx - A.cx) * -uy + (o.cy - A.cy) * ux) < thick * 0.45);
      if (!best || g.length > best.g.length || (g.length === best.g.length && ref > best.ref)) best = {g, ux, uy, ref};
    }
    const res = {state: 'none', blobs: cand, row: [], info: ''};
    if (!best) return res;
    const {ux, uy} = best;
    const g = best.g.map(o => ({o, t: o.cx * ux + o.cy * uy, L: lenAlong(o, ux, uy), M: lenAlong(o, -uy, ux)})).sort((p, q) => p.t - q.t);
    res.row = g.map(e => e.o);
    const gaps = []; for (let k = 1; k < g.length; k++) gaps.push(g[k].t - g[k - 1].t);
    const d = median(gaps), L = median(g.map(e => e.L)), M = median(g.map(e => e.M));
    const r1 = L / d, r2 = M / L;                     // largura/espaçamento e altura/largura
    const spread = Math.max(...g.map(e => e.L)) / Math.min(...g.map(e => e.L));
    res.info = g.length + ' botões · largura/espaço ' + r1.toFixed(2) + ' · altura/largura ' + r2.toFixed(2) + ' · vão/altura ' + ((d - L) / M).toFixed(2);
    if (g.length >= 3) {
      // casinha · Confirmar · voltar: a do meio é uma pílula bem mais larga
      const mid = spread > 1.45 && g.slice(1, -1).some(e => e.L > 1.35 * Math.min(g[0].L, g[g.length - 1].L) && e.M / e.L < 0.6);
      if (mid) res.state = 'confirm';
      else {
        // fica só com os botões de tamanho parecido (ex.: tela Início inteira, com o joystick junto)
        const h = g.filter(e => e.L > L / 1.45 && e.L < L * 1.45);
        const hg = []; for (let k = 1; k < h.length; k++) hg.push(h[k].t - h[k - 1].t);
        if (h.length >= 3) { const rr = median(h.map(e => e.L)) / median(hg); if (rr >= 0.5 && rr <= 1.1) res.state = 'home'; }
      }
    } else if (g.length === 2) {
      if (r1 < 0.6) res.state = 'confirm';
      // espaço entre as pílulas comparado à altura delas: Pausa/Cancelar ≥ 0.45, Início (com mão cobrindo) ≤ 0.33, em qualquer ângulo
      else if (r1 <= 1.1 && (d - L) / M >= 0.4) res.state = 'cut';
      // 2 botões quase quadrados e próximos: é o Início com a mão cobrindo parte; não decide
    }
    return res;
  }

  root.CamyDetector = {classify, isBlue};
})(typeof window !== 'undefined' ? window : globalThis);
