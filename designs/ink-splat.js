/*
 * InkSplat — インクの飛び散り・垂れ・しみを SVG で手続き的に生成する小さなヘルパー。
 * シード値から毎回同じ形を作るので、リロードしても模様は変わりません。
 *
 *   InkSplat.scatter([{ x: '90%', y: 80, size: 380, color: '#111', seed: 3 }, ...])
 *   InkSplat.svg({ seed: 7, color: '#1c2340', mirror: true })   // ロールシャッハ風
 *   InkSplat.drips({ seed: 2, color: '#ff2e88', width: 1200 })   // 垂れ
 */
(function (global) {
  const NS = 'http://www.w3.org/2000/svg';

  // xorshift 乱数（シード固定）
  const rng = (seed) => {
    let s = (Math.imul(seed + 1, 2654435761) >>> 0) || 1;
    return () => {
      s ^= s << 13; s >>>= 0;
      s ^= s >>> 17;
      s ^= s << 5; s >>>= 0;
      return s / 4294967296;
    };
  };
  const f = (n) => n.toFixed(1);

  // 閉じた点列を Catmull-Rom で滑らかなパスにする
  const smoothClosed = (pts) => {
    const n = pts.length;
    let d = `M${f(pts[0][0])},${f(pts[0][1])}`;
    for (let i = 0; i < n; i++) {
      const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
      const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
      const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
      d += `C${f(c1[0])},${f(c1[1])} ${f(c2[0])},${f(c2[1])} ${f(p2[0])},${f(p2[1])}`;
    }
    return d + 'Z';
  };

  // viewBox 0 0 200 200、中心 (100,100) の飛び散り 1 つ分の図形（SVG 文字列）
  const splatShapes = (seed, o = {}) => {
    const r = rng(seed);
    const base = o.base ?? 40;
    const n = 20 + Math.floor(r() * 10);
    const spikes = o.spikes ?? 7;
    const spikeAt = new Set();
    while (spikeAt.size < Math.min(spikes, n - 2)) spikeAt.add(Math.floor(r() * n));

    const pts = [];
    const tips = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + (r() - 0.5) * 0.15;
      if (spikeAt.has(i)) {
        // 細い指のような飛び出し
        const far = base * (1.35 + r() * 0.75);
        const w = 0.05 + r() * 0.05;
        pts.push([100 + Math.cos(a - w) * base * 0.95, 100 + Math.sin(a - w) * base * 0.95]);
        pts.push([100 + Math.cos(a) * far, 100 + Math.sin(a) * far]);
        pts.push([100 + Math.cos(a + w) * base * 0.95, 100 + Math.sin(a + w) * base * 0.95]);
        tips.push([a, far]);
      } else {
        const rad = base * (0.8 + r() * 0.32);
        pts.push([100 + Math.cos(a) * rad, 100 + Math.sin(a) * rad]);
      }
    }
    let out = `<path d="${smoothClosed(pts)}"/>`;

    // 指の先の玉
    for (const [a, far] of tips) {
      if (r() < 0.55) {
        const d = far + 4 + r() * 10;
        out += `<circle cx="${f(100 + Math.cos(a) * d)}" cy="${f(100 + Math.sin(a) * d)}" r="${f(1.5 + r() * 3)}"/>`;
      }
    }
    // 周囲の飛沫
    const drops = o.drops ?? 16;
    for (let i = 0; i < drops; i++) {
      const a = r() * Math.PI * 2;
      const d = base * 1.25 + Math.pow(r(), 0.8) * (92 - base * 1.25);
      const rad = Math.max(0.7, (7.5 - (d - base) / 7) * (0.35 + r() * 0.65));
      const x = 100 + Math.cos(a) * d, y = 100 + Math.sin(a) * d;
      if (r() < 0.3) {
        // 放射方向に伸びた飛沫
        out += `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(rad * 2.4)}" ry="${f(rad * 0.7)}" transform="rotate(${f((a * 180) / Math.PI)} ${f(x)} ${f(y)})"/>`;
      } else {
        out += `<circle cx="${f(x)}" cy="${f(y)}" r="${f(rad)}"/>`;
      }
    }
    return out;
  };

  // 共通フィルタを 1 度だけ文書に入れる
  let defsReady = false;
  const ensureDefs = () => {
    if (defsReady) return;
    defsReady = true;
    const holder = document.createElementNS(NS, 'svg');
    holder.setAttribute('width', '0');
    holder.setAttribute('height', '0');
    holder.setAttribute('aria-hidden', 'true');
    holder.style.position = 'absolute';
    holder.innerHTML = `
      <defs>
        <!-- 紙ににじんだ輪郭 -->
        <filter id="ink-rough" x="-10%" y="-10%" width="120%" height="120%">
          <feTurbulence type="fractalNoise" baseFrequency="0.045" numOctaves="3" seed="4" result="n"/>
          <feDisplacementMap in="SourceGraphic" in2="n" scale="5" xChannelSelector="R" yChannelSelector="G"/>
        </filter>
        <!-- 強めのにじみ（筆の枠線など） -->
        <filter id="ink-brush" x="-10%" y="-10%" width="120%" height="120%">
          <feTurbulence type="fractalNoise" baseFrequency="0.02 0.09" numOctaves="4" seed="9" result="n"/>
          <feDisplacementMap in="SourceGraphic" in2="n" scale="9" xChannelSelector="R" yChannelSelector="G"/>
        </filter>
        <!-- 水彩のにじみ -->
        <filter id="ink-wash" x="-20%" y="-20%" width="140%" height="140%">
          <feTurbulence type="fractalNoise" baseFrequency="0.018" numOctaves="4" seed="2" result="n"/>
          <feDisplacementMap in="SourceGraphic" in2="n" scale="18" xChannelSelector="R" yChannelSelector="G" result="d"/>
          <feGaussianBlur in="d" stdDeviation="1.2"/>
        </filter>
      </defs>`;
    document.body.prepend(holder);
  };

  // 飛び散り 1 つの <svg> 文字列
  const svg = (o = {}) => {
    ensureDefs();
    const seed = o.seed ?? 1;
    const color = o.color ?? '#111';
    const filter = o.filter === false ? '' : ` filter="url(#${o.filter || 'ink-rough'})"`;
    let shapes = splatShapes(seed, o);
    if (o.mirror) {
      // 左右反転したコピーと重ねて左右対称のしみにする
      shapes = `<g transform="translate(-16 0)">${shapes}</g><g transform="translate(200 0) scale(-1 1) translate(-16 0)">${shapes}</g>`;
    }
    const rim = o.rim
      ? `<g fill="none" stroke="${o.rim}" stroke-width="1.4" opacity=".55">${shapes}</g>`
      : '';
    return `<svg viewBox="0 0 200 200" xmlns="${NS}" aria-hidden="true"><g fill="${color}"${filter}>${shapes}${rim}</g></svg>`;
  };

  // 上から垂れるペンキの帯
  const drips = (o = {}) => {
    ensureDefs();
    const r = rng(o.seed ?? 1);
    const W = o.width ?? 1200, band = o.band ?? 18, maxLen = o.maxLen ?? 90;
    let d = `M0,0H${W}V${band}`;
    const circles = [];
    let x = W;
    // 右から左へ下辺をたどりながら垂れを作る
    while (x > 0) {
      const gap = 18 + r() * 70;
      x -= gap;
      if (x <= 10) break;
      const w = 6 + r() * 16;
      const len = band + 8 + Math.pow(r(), 1.6) * maxLen;
      const yWave = band + (r() - 0.5) * 4;
      d += `L${f(x + w / 2 + 4)},${f(yWave)}`;
      d += `Q${f(x + w / 2)},${f(yWave)} ${f(x + w / 2)},${f(yWave + 6)}`;
      d += `L${f(x + w / 2 - 1)},${f(len)}`;
      d += `A${f(w / 2)},${f(w / 2)} 0 0 1 ${f(x - w / 2 + 1)},${f(len)}`;
      d += `L${f(x - w / 2)},${f(yWave + 6)}`;
      d += `Q${f(x - w / 2)},${f(yWave)} ${f(x - w / 2 - 4)},${f(yWave)}`;
      if (r() < 0.35) circles.push(`<circle cx="${f(x)}" cy="${f(len + 10 + r() * 16)}" r="${f(w * 0.28)}"/>`);
      x -= w;
    }
    d += `L0,${band}Z`;
    const H = band + maxLen + 40;
    return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" xmlns="${NS}" aria-hidden="true"><g fill="${o.color || '#111'}" filter="url(#ink-rough)"><path d="${d}"/>${circles.join('')}</g></svg>`;
  };

  // ページ全体（body 基準）に飛び散りを配置する
  // item: { x, y, size, color, seed, rot, opacity, front, blend, ...svg オプション }
  const scatter = (items) => {
    ensureDefs();
    const layers = {};
    const layer = (front) => {
      const k = front ? 'front' : 'back';
      if (!layers[k]) {
        const el = document.createElement('div');
        el.className = `ink-layer ${k}`;
        el.setAttribute('aria-hidden', 'true');
        document.body.appendChild(el);
        layers[k] = el;
      }
      return layers[k];
    };
    const unit = (v) => (typeof v === 'number' ? `${v}px` : v);
    for (const it of items) {
      const box = document.createElement('div');
      box.style.left = unit(it.x);
      box.style.top = unit(it.y);
      box.style.width = box.style.height = unit(it.size ?? 200);
      box.style.setProperty('--rot', `${it.rot ?? 0}deg`);
      if (it.opacity != null) box.style.opacity = it.opacity;
      if (it.blend) box.style.mixBlendMode = it.blend;
      box.innerHTML = svg(it);
      layer(it.front).appendChild(box);
    }
  };

  global.InkSplat = { svg, drips, scatter };
})(window);
