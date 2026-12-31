/* HOYEON 2611010 — Mô phỏng vận hành offline
 * Trang HTML tĩnh, không phụ thuộc thư viện ngoài.
 * Trình tự / thông số đo / ngõ ra là mô hình minh họa dựng từ hồ sơ thiết kế trong repo:
 *   03-Hinh-anh/HOYEON-2611010, 05-BOM/NG-JIG-linh-kien.tsv,
 *   07-Huong-dan-AI/03-HOYEON-2611010/README.md,
 *   và hai chương trình mẫu 01-PatroAlignTestCamAuto, 02-Actro Measurement.
 */
(function () {
  'use strict';

  // ============================================================
  // 0. Tiện ích
  // ============================================================
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const nowMs = () => performance.now();
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const pad2 = (n) => String(n).padStart(2, '0');
  const hms = (d) => { d = d || new Date(); return pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds()); };
  const ease = (k) => (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt2 = (v) => Number(v).toFixed(2);
  const fmtSigned = (v) => (v >= 0 ? '+' : '-') + Math.abs(v).toFixed(2);
  const emptyProduct = () => ({ state: 'empty', h: null, w: null, reason: '' });

  // ============================================================
  // 1. Hình học sơ đồ máy & thông số minh họa
  // ============================================================
  const STATION_X = { LOAD: 108, INSPECT: 420 };
  const POCKET_DX = [-70, -50, -30, -10, 10, 30, 50, 70];
  const POCKET_COUNT = POCKET_DX.length;
  const TRAY_SLOTS = [                                 // 6 chỗ trong khay NG
    { x: 762, y: 317 }, { x: 792, y: 317 }, { x: 822, y: 317 },
    { x: 762, y: 338 }, { x: 792, y: 338 }, { x: 822, y: 338 }
  ];
  const HEAD_Y0 = 196, HEAD_TRAVEL = 62;               // y0 = HEAD_Y0 + z * HEAD_TRAVEL + laneY
  const VISION = {                                     // thông số MINH HỌA (không phải bài đo thật)
    H: { spec: 10.00, tol: 0.10, offset: 0.02 },
    W: { spec: 6.00, tol: 0.08, offset: -0.01 }
  };

  // ============================================================
  // 2. Trạng thái mô phỏng
  // ============================================================
  const S = {
    state: 'IDLE',              // IDLE | RUNNING | PAUSED | FAULT | ESTOP
    stepCode: 'SẴN SÀNG',
    stepText: 'Máy ở trạng thái nghỉ — nhấn START (P0001) để bắt đầu',
    speed: 2,
    ngRate: 15,
    pattern: 'full',
    dryRun: false,
    areaBlocked: false,
    cam2Down: false,
    emgPressed: false,
    fault: null,                // { code, msg }
    triggerIndex: 0,
    visionRes: [0, 0],          // 0 = chưa có, 1 = OK, 2 = NG (mô phỏng Vision Result 1/2)
    plcTriggerUntil: 0,
    startPulseUntil: 0,
    stopPulseUntil: 0,
    camTrigUntil: [0, 0],
    scanJigId: null,
    jigs: [],
    head: { x: 420, z: 0, laneY: 0, l1: false, l2: false, grip: false, holding: null, cyl: 'UP' },
    jigMoving: false,
    gantryMoving: false,
    activeJig: null,
    pausedStep: null,
    ngTray: [null, null, null, null, null, null],
    ngTransfer: 0,
    ngPresent: true,
    results: [],
    nextNo: 1,
    stats: { ok: 0, ng: 0, total: 0, jigs: 0, lastCycleMs: null },
    logs: [],
    cycleStartSim: null
  };
  let productSeq = 0;

  // Tham chiếu DOM của sơ đồ máy (script đặt cuối body nên DOM đã sẵn sàng)
  const headGroup = $('#head');
  const carriage = $('#carriage');
  const zSlide = $('#zSlide');
  const ring1 = $('#ring1'), ring2 = $('#ring2');
  const cone1 = $('#cone1'), cone2 = $('#cone2');
  const halo1 = $('#halo1'), halo2 = $('#halo2');
  const gLeft = $('#gLeft'), gRight = $('#gRight'), heldProduct = $('#heldProduct');
  const towerGreen = $('#towerGreen'), towerYellow = $('#towerYellow'), towerRed = $('#towerRed');
  const towerGreenHalo = $('#towerGreenHalo'), towerYellowHalo = $('#towerYellowHalo'), towerRedHalo = $('#towerRedHalo');
  const areaBeam = $('#areaBeam'), areaLabel = $('#areaLabel');
  const monitorState = $('#monitorState'), monitorSub = $('#monitorSub');
  const motionView = $('#motionView'), motionHead = $('#motionHead'), motionZ = $('#motionZ');
  const motionCam1 = $('#motionCam1'), motionCam2 = $('#motionCam2'), motionGrip = $('#motionGrip');
  const motionArea = $('#motionArea');
  const MOTION_SCALE = 0.64;
  const motionNg = $('#motionNg'), motionNgHands = $('#motionNgHands');
  const machineNg = $('#ngTray'), machineNgHands = $('#machineNgHands');
  const MOTION_STATION_Y = { LOAD: 336, INSPECT: 216 };

  function motionY(x) {
    const t = (x - STATION_X.LOAD) / (STATION_X.INSPECT - STATION_X.LOAD);
    return MOTION_STATION_Y.LOAD + t * (MOTION_STATION_Y.INSPECT - MOTION_STATION_Y.LOAD);
  }

  function makeJig(id, station) {
    const root = $('#jig' + id);
    const pockets = $('.jig-pockets', root);
    for (const dx of POCKET_DX) {
      const pocket = document.createElementNS(SVG_NS, 'rect');
      pocket.setAttribute('x', dx - 9);
      pocket.setAttribute('y', '314');
      pocket.setAttribute('width', '18');
      pocket.setAttribute('height', '26');
      pocket.setAttribute('rx', '2');
      pockets.appendChild(pocket);
    }
    return {
      id, x: STATION_X[station], station, laneY: 0, present: false, carry: 0,
      products: Array.from({ length: POCKET_COUNT }, emptyProduct),
      scanIdx: -1,
      els: { root, top: $('#motionJig1'), topHands: $('#motionHands'), hands: $('#machineHands'), products: $('.jig-products', root), scan: $('.scan-ring', root) }
    };
  }
  S.jigs = [makeJig(1, 'LOAD')];

  // ============================================================
  // 3. Sinh sản phẩm & đánh giá (mô phỏng theo kiểu Actro)
  // ============================================================
  function makeProduct() {
    const wantNg = !S.dryRun && Math.random() * 100 < S.ngRate;
    const near = (m) => {
      const v = m.spec + (Math.random() * 2 - 1) * m.tol * 0.72;
      return Math.round(v * 100) / 100;
    };
    let h = near(VISION.H), w = near(VISION.W);
    if (wantNg) {
      const which = Math.random() < 0.65 ? 'H' : 'W';
      const m = which === 'H' ? VISION.H : VISION.W;
      const over = m.tol + 0.03 + Math.random() * (which === 'H' ? 0.20 : 0.15);
      const v = Math.round((m.spec + (Math.random() < 0.5 ? -1 : 1) * over) * 100) / 100;
      if (which === 'H') h = v; else w = v;
    }
    return { id: ++productSeq, state: 'raw', h, w, reason: '' };
  }

  function makeProducts() {
    let flags = POCKET_DX.map(() => S.pattern === 'full' || Math.random() < 0.82);
    if (S.pattern === 'half') {
      const indices = POCKET_DX.map((_, i) => i);
      // Pick exactly half the pockets without replacement.
      flags = flags.fill(false);
      for (let i = 0; i < POCKET_COUNT / 2; i++) {
        const pick = Math.floor(Math.random() * indices.length);
        flags[indices.splice(pick, 1)[0]] = true;
      }
    }
    if (!flags.some(Boolean)) flags[Math.floor(Math.random() * POCKET_COUNT)] = true;
    return flags.map((filled) => filled ? makeProduct() : emptyProduct());
  }

  function evaluate(p) {
    const dH = p.h - VISION.H.spec, dW = p.w - VISION.W.spec;
    const okH = Math.abs(dH) <= VISION.H.tol + 1e-9;
    const okW = Math.abs(dW) <= VISION.W.tol + 1e-9;
    const parts = [];
    if (!okH) parts.push('H ' + fmtSigned(dH) + ' mm (ngoài ±' + fmt2(VISION.H.tol) + ')');
    if (!okW) parts.push('W ' + fmtSigned(dW) + ' mm (ngoài ±' + fmt2(VISION.W.tol) + ')');
    return { ok: okH && okW, okH, okW, dH, dW, reason: parts.join('; ') };
  }

  // ============================================================
  // 4. Vẽ sản phẩm lên jig SVG + khay NG
  // ============================================================
  function paintJig(jig) {
    const g = jig.els.products;
    while (g.children.length < POCKET_COUNT) {
      const r = document.createElementNS(SVG_NS, 'rect');
      r.setAttribute('rx', '2');
      g.appendChild(r);
    }
    for (let i = 0; i < POCKET_COUNT; i++) {
      const r = g.children[i], p = jig.products[i];
      const visible = !!p && p.state !== 'empty' && p.state !== 'removed' && p.state !== 'held';
      if (!visible) { r.style.display = 'none'; continue; }
      r.style.display = '';
      const dx = POCKET_DX[i];
      r.setAttribute('x', dx - 7); r.setAttribute('y', '318');
      r.setAttribute('width', '14'); r.setAttribute('height', '18');
      let fill = '#6ea8e6', stroke = '#bae6fd';
      if (p.state === 'ok') { fill = '#34d399'; stroke = '#a7f3d0'; }
      else if (p.state === 'ng') { fill = '#f87171'; stroke = '#fecaca'; }
      else if (jig.scanIdx === i && S.scanJigId === jig.id) { fill = '#67e8f9'; stroke = '#f0fdff'; }
      r.setAttribute('fill', fill); r.setAttribute('stroke', stroke); r.setAttribute('stroke-width', '1');
    }
  }

  function paintNgTray() {
    motionNg.setAttribute('transform', 'translate(0,' + (S.ngTransfer * 376).toFixed(2) + ')');
    machineNg.setAttribute('transform', 'translate(0,' + (S.ngTransfer * 212).toFixed(2) + ')');
    const visibility = S.ngPresent ? 'visible' : 'hidden';
    motionNg.setAttribute('visibility', visibility);
    machineNg.setAttribute('visibility', visibility);
    const hands = S.ngPresent && S.ngTransfer > 0 ? 'visible' : 'hidden';
    motionNgHands.setAttribute('visibility', hands);
    machineNgHands.setAttribute('visibility', hands);
    const g = $('#ngProducts');
    while (g.children.length < 6) {
      const r = document.createElementNS(SVG_NS, 'rect');
      r.setAttribute('rx', '2'); r.setAttribute('width', '14'); r.setAttribute('height', '13');
      g.appendChild(r);
    }
    for (let i = 0; i < TRAY_SLOTS.length; i++) {
      const r = g.children[i], item = S.ngTray[i], s = TRAY_SLOTS[i];
      if (!item) { r.style.display = 'none'; continue; }
      r.style.display = '';
      r.setAttribute('x', s.x - 7); r.setAttribute('y', s.y - 6.5);
      r.setAttribute('fill', '#f87171'); r.setAttribute('stroke', '#fecaca'); r.setAttribute('stroke-width', '1');
    }
  }

  // ============================================================
  // 5. Camera viewport (canvas mô phỏng)
  // ============================================================
  const cam = {
    1: { canvas: $('#cam1'), badge: $('#cam1Badge'), info: $('#cam1Info'), ms: $('#cam1Ms'), flash: $('#cam1Flash') },
    2: { canvas: $('#cam2'), badge: $('#cam2Badge'), info: $('#cam2Info'), ms: $('#cam2Ms'), flash: $('#cam2Flash') }
  };
  cam[1].ctx = cam[1].canvas.getContext('2d');
  cam[2].ctx = cam[2].canvas.getContext('2d');

  function setCamBadge(n, cls, text) {
    cam[n].badge.className = 'cam-badge' + (cls ? ' ' + cls : '');
    cam[n].badge.textContent = text;
  }
  function flashCam(n) {
    const f = cam[n].flash;
    f.classList.remove('flash');
    void f.offsetWidth;
    f.classList.add('flash');
  }
  function setCamBusy(n, jigId, slotIdx) {
    setCamBadge(n, 'busy', 'ĐANG CHỤP');
    cam[n].info.textContent = 'JIG ' + jigId + ' · ô ' + (slotIdx + 1) + '/' + POCKET_COUNT + ' — đang phơi sáng / xử lý';
    cam[n].ms.textContent = '… ms';
  }
  function setCamResult(n, p, slotIdx, jigId, ms) {
    const m = n === 1 ? VISION.H : VISION.W;
    const v = n === 1 ? p.h : p.w;
    const okM = Math.abs(v - m.spec) <= m.tol + 1e-9;
    setCamBadge(n, okM ? 'ok' : 'ng', okM ? 'OK' : 'NG');
    cam[n].info.textContent = 'JIG ' + jigId + ' · ô ' + (slotIdx + 1) + '/' + POCKET_COUNT + ' · ' + (n === 1 ? 'H' : 'W') + ' = ' + fmt2(v) + ' mm (Spec ' + fmt2(m.spec) + ' ± ' + fmt2(m.tol) + ')';
    cam[n].ms.textContent = ms.toFixed(1) + ' ms';
  }

  function rr(ctx, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }
  function dimArrow(ctx, x, y, dir, col) {
    ctx.fillStyle = col; ctx.beginPath();
    if (dir === 'up') { ctx.moveTo(x, y); ctx.lineTo(x - 5, y + 11); ctx.lineTo(x + 5, y + 11); }
    else if (dir === 'down') { ctx.moveTo(x, y); ctx.lineTo(x - 5, y - 11); ctx.lineTo(x + 5, y - 11); }
    else if (dir === 'left') { ctx.moveTo(x, y); ctx.lineTo(x + 11, y - 5); ctx.lineTo(x + 11, y + 5); }
    else { ctx.moveTo(x, y); ctx.lineTo(x - 11, y - 5); ctx.lineTo(x - 11, y + 5); }
    ctx.closePath(); ctx.fill();
  }

  function drawCamIdle(camNo) {
    const ctx = cam[camNo].ctx, CW = 640, CH = 360;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#050a13'; ctx.fillRect(0, 0, CW, CH);
    for (let y = 0; y < CH; y += 32) {
      for (let x = 0; x < CW; x += 32) {
        if (((x + y) / 32) % 2 === 0) { ctx.fillStyle = 'rgba(255,255,255,.016)'; ctx.fillRect(x, y, 32, 32); }
      }
    }
    const down = camNo === 2 && S.cam2Down;
    ctx.strokeStyle = down ? 'rgba(248,113,113,.6)' : 'rgba(56,189,248,.28)';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(CW / 2, CH / 2, 58, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(CW / 2 - 82, CH / 2); ctx.lineTo(CW / 2 + 82, CH / 2);
    ctx.moveTo(CW / 2, CH / 2 - 82); ctx.lineTo(CW / 2, CH / 2 + 82);
    ctx.stroke();
    if (down) {
      ctx.beginPath();
      ctx.moveTo(CW / 2 - 26, CH / 2 - 26); ctx.lineTo(CW / 2 + 26, CH / 2 + 26);
      ctx.moveTo(CW / 2 + 26, CH / 2 - 26); ctx.lineTo(CW / 2 - 26, CH / 2 + 26);
      ctx.stroke();
    }
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = down ? '#fca5a5' : '#7dd3fc';
    ctx.font = '700 15px "Segoe UI", sans-serif';
    ctx.fillText('CAMERA ' + camNo + ' · MV-CU120-10UM', 18, 32);
    ctx.textAlign = 'center';
    ctx.fillStyle = down ? '#fecaca' : '#cbd5e1';
    ctx.font = '700 18px "Segoe UI", sans-serif';
    ctx.fillText(down ? 'MẤT KẾT NỐI CAMERA 2' : 'CHỜ PLC TRIGGER', CW / 2, CH / 2 + 120);
    ctx.fillStyle = '#64748b'; ctx.font = '500 13px "Segoe UI", sans-serif';
    ctx.fillText(down ? 'Tín hiệu camera 2 bị ngắt (mô phỏng sự cố)' : 'Chưa có ảnh — chờ chu trình kiểm tra', CW / 2, CH / 2 + 143);
  }

  function drawAllIdle() {
    for (const n of [1, 2]) {
      drawCamIdle(n);
      if (n === 2 && S.cam2Down) {
        setCamBadge(2, 'off', 'MẤT KẾT NỐI');
        cam[2].info.textContent = 'Camera 2 mất kết nối — không có ảnh';
        cam[2].ms.textContent = '— ms';
      } else {
        setCamBadge(n, '', 'CHỜ TRIGGER');
        cam[n].info.textContent = 'Chưa có ảnh — chờ PLC Trigger';
        cam[n].ms.textContent = '— ms';
      }
    }
  }

  function drawCamCapture(camNo, p, slotIdx, jigId, ms) {
    const ctx = cam[camNo].ctx, CW = 640, CH = 360;
    if (camNo === 2 && S.cam2Down) { drawCamIdle(camNo); return; }
    const metric = camNo === 1 ? VISION.H : VISION.W;
    const isH = camNo === 1;
    const val = isH ? p.h : p.w;
    const offset = metric.offset;
    const raw = val - offset;
    const okM = Math.abs(val - metric.spec) <= metric.tol + 1e-9;
    const col = okM ? '#34d399' : '#f87171';

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, CW, CH);
    const bg = ctx.createLinearGradient(0, 0, 0, CH);
    bg.addColorStop(0, '#081120'); bg.addColorStop(1, '#040810');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, CW, CH);

    // lưới nền
    ctx.strokeStyle = 'rgba(56,189,248,.065)'; ctx.lineWidth = 1; ctx.beginPath();
    for (let x = 0; x <= CW; x += 32) { ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, CH); }
    for (let y = 0; y <= CH; y += 32) { ctx.moveTo(0, y + 0.5); ctx.lineTo(CW, y + 0.5); }
    ctx.stroke();

    // sản phẩm mô phỏng
    const cx = 312, cy = 192;
    const pxW = 150 * (1 + ((p.w - VISION.W.spec) / VISION.W.tol) * 0.055);
    const pxH = 176 * (1 + ((p.h - VISION.H.spec) / VISION.H.tol) * 0.055);
    const rot = (((p.id || 0) % 7) - 3) * 0.010;
    const top = cy - pxH / 2, bottom = cy + pxH / 2, left = cx - pxW / 2, right = cx + pxW / 2;

    ctx.save();
    ctx.translate(cx, cy); ctx.rotate(rot);
    ctx.shadowColor = 'rgba(56,189,248,.35)'; ctx.shadowBlur = 26;
    rr(ctx, -pxW / 2, -pxH / 2, pxW, pxH, 22);
    const pg = ctx.createLinearGradient(-pxW / 2, -pxH / 2, pxW / 2, pxH / 2);
    pg.addColorStop(0, '#c9d7ea'); pg.addColorStop(0.5, '#8ea3bf'); pg.addColorStop(1, '#637893');
    ctx.fillStyle = pg; ctx.fill();
    ctx.shadowBlur = 0; ctx.shadowColor = 'transparent';
    ctx.strokeStyle = okM ? '#e2ecfa' : '#fecaca'; ctx.lineWidth = 2; ctx.stroke();
    // cửa sổ / chi tiết
    rr(ctx, -pxW * 0.30, -pxH * 0.30, pxW * 0.60, pxH * 0.32, 10);
    ctx.fillStyle = 'rgba(13,25,42,.88)'; ctx.fill();
    ctx.strokeStyle = 'rgba(148,197,255,.55)'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.fillStyle = 'rgba(148,197,255,.38)';
    ctx.fillRect(-pxW * 0.20, -pxH * 0.21, pxW * 0.40, 4);
    ctx.fillRect(-pxW * 0.20, -pxH * 0.13, pxW * 0.26, 4);
    // chân pin
    ctx.fillStyle = '#cbd5e1';
    for (let i = 0; i < 7; i++) {
      const x = -pxW * 0.36 + i * (pxW * 0.72 / 6);
      ctx.fillRect(x - 4, pxH / 2 - 3, 8, 15);
    }
    ctx.fillStyle = '#334155'; ctx.beginPath(); ctx.arc(-pxW / 2 + 18, -pxH / 2 + 18, 7, 0, Math.PI * 2); ctx.fill();
    ctx.restore();

    // ROI + góc ngắm
    const roi = { x: 172, y: 58, w: 280, h: 268 };
    ctx.strokeStyle = 'rgba(103,232,249,.6)'; ctx.lineWidth = 1.4; ctx.setLineDash([7, 6]);
    ctx.strokeRect(roi.x + 0.5, roi.y + 0.5, roi.w, roi.h); ctx.setLineDash([]);
    ctx.strokeStyle = '#67e8f9'; ctx.lineWidth = 3; const tick = 15;
    [[roi.x, roi.y, 1, 1], [roi.x + roi.w, roi.y, -1, 1], [roi.x, roi.y + roi.h, 1, -1], [roi.x + roi.w, roi.y + roi.h, -1, -1]].forEach((a) => {
      const x = a[0], y = a[1], sx = a[2], sy = a[3];
      ctx.beginPath(); ctx.moveTo(x + sx * tick, y); ctx.lineTo(x, y); ctx.lineTo(x, y + sy * tick); ctx.stroke();
    });
    // tâm ngắm
    ctx.strokeStyle = 'rgba(148,197,255,.35)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(cx - 16, cy); ctx.lineTo(cx + 16, cy); ctx.moveTo(cx, cy - 16); ctx.lineTo(cx, cy + 16); ctx.stroke();

    const labelMain = (isH ? 'H' : 'W') + ' = ' + fmt2(val) + ' mm';
    const labelSpec = 'Spec ' + fmt2(metric.spec) + ' ± ' + fmt2(metric.tol);

    if (isH) {
      // đường đo chiều cao H (thẳng đứng) bên phải sản phẩm
      const dx = 500;
      ctx.strokeStyle = 'rgba(148,197,255,.42)'; ctx.setLineDash([4, 4]); ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(right, top); ctx.lineTo(dx + 8, top); ctx.moveTo(right, bottom); ctx.lineTo(dx + 8, bottom); ctx.stroke(); ctx.setLineDash([]);
      ctx.strokeStyle = col; ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.moveTo(dx, top); ctx.lineTo(dx, bottom); ctx.stroke();
      dimArrow(ctx, dx, top, 'up', col); dimArrow(ctx, dx, bottom, 'down', col);
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.arc(cx, top, 4, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(cx, bottom, 4, 0, Math.PI * 2); ctx.fill();
      // nhãn kết quả điểm đo
      const bx = 512, by = cy - 36, bw = 118, bh = 72;
      ctx.fillStyle = 'rgba(5,12,22,.92)'; rr(ctx, bx, by, bw, bh, 8); ctx.fill();
      ctx.strokeStyle = col; ctx.lineWidth = 1.4; ctx.stroke();
      ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = col; ctx.font = '700 17px "Segoe UI", sans-serif'; ctx.fillText(labelMain, bx + 8, by + 25);
      ctx.fillStyle = '#9fb3cf'; ctx.font = '600 12px "Segoe UI", sans-serif'; ctx.fillText(labelSpec, bx + 8, by + 45);
      ctx.fillStyle = okM ? '#86efac' : '#fca5a5'; ctx.font = '700 11px "Segoe UI", sans-serif';
      ctx.fillText(okM ? 'TRONG DUNG SAI' : 'NGOÀI DUNG SAI', bx + 8, by + 63);
    } else {
      // đường đo chiều rộng W (nằm ngang) phía trên sản phẩm
      const dy = 76;
      ctx.strokeStyle = 'rgba(148,197,255,.42)'; ctx.setLineDash([4, 4]); ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(left, top); ctx.lineTo(left, dy - 8); ctx.moveTo(right, top); ctx.lineTo(right, dy - 8); ctx.stroke(); ctx.setLineDash([]);
      ctx.strokeStyle = col; ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.moveTo(left, dy); ctx.lineTo(right, dy); ctx.stroke();
      dimArrow(ctx, left, dy, 'left', col); dimArrow(ctx, right, dy, 'right', col);
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.arc(left, cy, 4, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(right, cy, 4, 0, Math.PI * 2); ctx.fill();
      // nhãn nổi phía trên
      const bx = cx - 98, by = 10, bw = 196, bh = 48;
      ctx.fillStyle = 'rgba(5,12,22,.92)'; rr(ctx, bx, by, bw, bh, 8); ctx.fill();
      ctx.strokeStyle = col; ctx.lineWidth = 1.4; ctx.stroke();
      ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = col; ctx.font = '700 17px "Segoe UI", sans-serif'; ctx.fillText(labelMain, bx + 10, by + 21);
      ctx.fillStyle = '#9fb3cf'; ctx.font = '600 12px "Segoe UI", sans-serif';
      ctx.fillText(labelSpec + ' · ' + (okM ? 'trong dung sai' : 'ngoài dung sai'), bx + 10, by + 39);
    }

    // HUD góc trên trái
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#7dd3fc'; ctx.font = '700 13.5px "Segoe UI", sans-serif';
    ctx.fillText('CAM ' + camNo + ' · MV-CU120-10UM', 16, 26);
    ctx.fillStyle = '#cbd5e1'; ctx.font = '600 13px "Segoe UI", sans-serif';
    ctx.fillText('JIG ' + jigId + ' · Ô ' + (slotIdx + 1) + '/' + POCKET_COUNT + ' · T' + (slotIdx + 1), 16, 46);

    // Badge kết quả điểm đo góc trên phải
    const bdgW = 92, bdgH = 30, bdgX = CW - bdgW - 14, bdgY = 14;
    ctx.fillStyle = okM ? 'rgba(52,211,153,.16)' : 'rgba(248,113,113,.2)';
    rr(ctx, bdgX, bdgY, bdgW, bdgH, 15); ctx.fill();
    ctx.strokeStyle = col; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.fillStyle = okM ? '#a7f3d0' : '#fecaca'; ctx.font = '800 14px "Segoe UI", sans-serif'; ctx.textAlign = 'center';
    ctx.fillText((isH ? 'H' : 'W') + ' · ' + (okM ? 'OK' : 'NG'), bdgX + bdgW / 2, bdgY + 20);

    // HUD dưới
    ctx.fillStyle = 'rgba(3,8,16,.78)'; ctx.fillRect(0, 334, CW, 26);
    ctx.textAlign = 'left'; ctx.fillStyle = '#93c5fd'; ctx.font = '600 12.5px "Segoe UI", sans-serif';
    ctx.fillText('Value thô ' + fmt2(raw) + ' + Offset ' + (offset >= 0 ? '+' : '') + fmt2(offset) + ' = ' + fmt2(val) + ' mm', 14, 352);
    ctx.textAlign = 'right'; ctx.fillStyle = '#64748b'; ctx.font = '500 12px "Segoe UI", sans-serif';
    ctx.fillText(ms.toFixed(1) + ' ms · 12 MP · phơi sáng 900 µs (mô phỏng)', CW - 14, 352);
    ctx.textAlign = 'left';
  }

  // ============================================================
  // 6. Tham chiếu DOM & hàm vẽ giao diện
  // ============================================================
  const els = {
    notice: $('#notice'), stepCode: $('#stepCode'), stepText: $('#stepText'), stepTime: $('#stepTime'),
    statePill: $('#statePill'), stateText: $('#stateText'), progress: $('#progress'),
    clock: $('#clock'),
    cntOk: $('#cntOk'), cntNg: $('#cntNg'), cntTotal: $('#cntTotal'), cntRate: $('#cntRate'),
    cntJigs: $('#cntJigs'), cntCycle: $('#cntCycle'),
    miniBody: $('#miniTable tbody'), miniEmpty: $('#miniEmpty'),
    fullBody: $('#fullTable tbody'), resultsHint: $('#resultsHint'),
    specTotal: $('#specTotal'), specNg: $('#specNg'),
    log: $('#log'),
    btnStart: $('#btnStart'), btnStop: $('#btnStop'), btnReset: $('#btnReset'), btnEmg: $('#btnEmg'),
    emgHint: $('#emgHint'), btnDry: $('#btnDry'), btnArea: $('#btnArea'), btnCam2Down: $('#btnCam2Down'),
    rngSpeed: $('#rngSpeed'), valSpeed: $('#valSpeed'), rngNg: $('#rngNg'), valNg: $('#valNg'), selPattern: $('#selPattern'),
    chipPlc: $('#chipPlc'), chipServo: $('#chipServo'), chipCam1: $('#chipCam1'), chipCam2: $('#chipCam2'), chipVision: $('#chipVision'),
    lightbox: $('#lightbox'), lightboxImg: $('#lightboxImg'), lightboxCap: $('#lightboxCap')
  };

  function setNotice(text, kind) {
    els.notice.className = 'notice' + (kind ? ' ' + kind : '');
    els.notice.textContent = text;
  }
  function setStep(code, text) {
    S.stepCode = code;
    S.stepText = text;
    els.stepCode.textContent = code;
    els.stepText.textContent = text;
  }

  // ---------- Tháp đèn, trạng thái, nút bấm ----------
  function setLamp(el, halo, on) {
    if (!el) return;
    el.style.opacity = on ? '1' : '.16';
    if (halo) halo.classList.toggle('on', !!on);
  }
  function applyTower() {
    const run = S.state === 'RUNNING';
    const warn = S.state === 'PAUSED' || S.state === 'IDLE';
    const err = S.state === 'FAULT' || S.state === 'ESTOP';
    setLamp(towerGreen, towerGreenHalo, run);
    setLamp(towerYellow, towerYellowHalo, warn);
    setLamp(towerRed, towerRedHalo, err);
  }
  function applyStateUI() {
    els.statePill.dataset.state = S.state;
    els.stateText.textContent = S.state;
    areaBeam.classList.toggle('blocked', S.areaBlocked);
    motionArea.setAttribute('visibility', S.areaBlocked ? 'visible' : 'hidden');
    areaLabel.classList.toggle('blocked', S.areaBlocked);
    els.progress.classList.toggle('busy', S.state === 'RUNNING');
    els.stepCode.textContent = S.stepCode;
    els.stepText.textContent = S.stepText;
    els.stepTime.textContent = 'Chu kỳ: ' + (S.stats.lastCycleMs ? (S.stats.lastCycleMs / 1000).toFixed(1) + ' s (mô phỏng)' : '—');
    monitorState.textContent = S.state;
    monitorState.setAttribute('fill', (S.state === 'FAULT' || S.state === 'ESTOP') ? '#7f1d1d' : (S.state === 'PAUSED' ? '#78350f' : '#062033'));
    monitorSub.textContent = S.fault ? S.fault.code : (S.state === 'RUNNING' ? 'chu trình tự động' : (S.state === 'PAUSED' ? 'đang tạm dừng' : 'mô phỏng offline'));
    els.btnStart.disabled = S.state === 'RUNNING';
    els.btnStop.disabled = S.state !== 'RUNNING';
    els.btnEmg.classList.toggle('pressed', S.emgPressed);
    els.btnEmg.setAttribute('aria-pressed', String(S.emgPressed));
    els.emgHint.textContent = S.emgPressed ? 'Đang nhấn — nhấn lần nữa để nhả nút' : 'Nhấn để kích hoạt — nhấn lần nữa để nhả nút';
    els.btnDry.classList.toggle('on', S.dryRun); els.btnDry.setAttribute('aria-pressed', String(S.dryRun));
    els.btnArea.classList.toggle('on', S.areaBlocked); els.btnArea.setAttribute('aria-pressed', String(S.areaBlocked));
    els.btnCam2Down.classList.toggle('on', S.cam2Down); els.btnCam2Down.setAttribute('aria-pressed', String(S.cam2Down));
    els.valSpeed.textContent = '×' + S.speed.toFixed(1);
    els.valNg.textContent = S.ngRate + '%';
    els.chipCam2.className = 'chip ' + (S.cam2Down ? 'bad' : 'ok');
    els.chipServo.className = 'chip ' + ((S.state === 'FAULT' || S.state === 'ESTOP') ? 'bad' : 'ok');
    els.chipVision.className = 'chip ' + ((S.state === 'FAULT' || S.state === 'ESTOP') ? 'bad' : 'ok');
  }

  // ---------- Đối tượng SVG ----------
  function renderJig(jig) {
    jig.els.root.setAttribute('transform', 'translate(' + jig.x.toFixed(2) + ',' + (jig.carry * 212).toFixed(2) + ')');
    jig.els.root.classList.toggle('active', S.activeJig === jig.id);
    const y = motionY(jig.x) + jig.carry * 230;
    jig.els.top.setAttribute('transform', 'translate(320,' + y.toFixed(2) + ') scale(' + MOTION_SCALE + ')');
    const visibility = jig.present ? 'visible' : 'hidden';
    jig.els.root.setAttribute('visibility', visibility);
    jig.els.top.setAttribute('visibility', visibility);
    const hands = jig.present && jig.carry > 0 ? 'visible' : 'hidden';
    jig.els.hands.setAttribute('visibility', hands);
    jig.els.topHands.setAttribute('visibility', hands);
    paintJig(jig);
    if (jig.scanIdx >= 0 && S.scanJigId === jig.id) {
      jig.els.scan.setAttribute('x', POCKET_DX[jig.scanIdx] - 10);
      jig.els.scan.classList.add('on');
    } else {
      jig.els.scan.classList.remove('on');
    }
  }
  function renderJigs() { for (const j of S.jigs) renderJig(j); }
  function setActiveJig(jig) {
    S.activeJig = jig ? jig.id : null;
    for (const j of S.jigs) j.els.root.classList.toggle('active', j === jig);
  }
  function setScan(jig, idx) {
    for (const j of S.jigs) j.scanIdx = -1;
    S.scanJigId = jig ? jig.id : null;
    if (jig && idx >= 0) jig.scanIdx = idx;
    renderJigs();
  }
  function renderHead() {
    const h = S.head;
    const y = HEAD_Y0 + h.z * HEAD_TRAVEL + h.laneY;
    headGroup.setAttribute('transform', 'translate(' + h.x.toFixed(2) + ',' + y.toFixed(2) + ')');
    carriage.setAttribute('transform', 'translate(' + h.x.toFixed(2) + ',0)');
    const topX = 320 + (h.x - STATION_X.INSPECT) * MOTION_SCALE;
    motionHead.setAttribute('transform', 'translate(' + topX.toFixed(2) + ',0)');
    motionZ.setAttribute('y', (217 + h.z * 69).toFixed(2));
    motionCam1.classList.toggle('on', h.l1);
    motionCam2.classList.toggle('on', h.l2);
    motionGrip.classList.toggle('holding', Boolean(h.holding));
    zSlide.setAttribute('x', (h.x - 12).toFixed(2));
    zSlide.setAttribute('height', (8 + h.z * HEAD_TRAVEL).toFixed(1));
    ring1.classList.toggle('on', h.l1); cone1.classList.toggle('on', h.l1); halo1.classList.toggle('on', h.l1);
    ring2.classList.toggle('on', h.l2); cone2.classList.toggle('on', h.l2); halo2.classList.toggle('on', h.l2);
    gLeft.setAttribute('x', h.grip ? '-9' : '-13');
    gRight.setAttribute('x', h.grip ? '4' : '8');
    heldProduct.setAttribute('visibility', h.holding ? 'visible' : 'hidden');
  }

  // ---------- Bộ đếm, bảng kết quả, nhật ký ----------
  function renderCounters() {
    const st = S.stats;
    els.cntOk.textContent = st.ok;
    els.cntNg.textContent = st.ng;
    els.cntTotal.textContent = st.total;
    els.cntRate.textContent = (st.total ? (st.ok / st.total * 100) : 0).toFixed(1) + '%';
    els.cntJigs.textContent = st.jigs;
    els.cntCycle.textContent = st.lastCycleMs ? (st.lastCycleMs / 1000).toFixed(1) + ' s' : '—';
    els.stepTime.textContent = 'Chu kỳ: ' + (st.lastCycleMs ? (st.lastCycleMs / 1000).toFixed(1) + ' s (mô phỏng)' : '—');
    els.specTotal.textContent = st.total + ' SP';
    els.specNg.textContent = st.ng + ' NG';
  }
  function resultMetricCell(v, ok) {
    if (v == null) return '<td class="num dim">—</td>';
    return '<td class="num ' + (ok ? 'val-ok' : 'val-bad') + '">' + fmt2(v) + '</td>';
  }
  function renderResults() {
    const list = S.results;
    const mini = list.slice(-8).reverse().map((r) =>
      '<tr class="' + (r.ok ? '' : 'row-ng') + '"><td>' + r.no + '</td><td class="mut">' + r.t + '</td><td>J' + r.jig + '·' + r.slot + '</td>' +
      '<td class="num">' + fmt2(r.h) + '</td><td class="num">' + fmt2(r.w) + '</td>' +
      '<td><span class="badge ' + (r.ok ? 'badge-ok' : 'badge-ng') + '">' + (r.ok ? 'OK' : 'NG') + '</span></td></tr>'
    ).join('');
    els.miniBody.innerHTML = mini;
    els.miniEmpty.style.display = list.length ? 'none' : '';

    const shown = list.slice(-500).reverse();
    const full = shown.map((r) => {
      const okH = Math.abs(r.h - VISION.H.spec) <= VISION.H.tol + 1e-9;
      const okW = Math.abs(r.w - VISION.W.spec) <= VISION.W.tol + 1e-9;
      const note = r.ok ? (r.note || 'Trong dung sai') : (r.note ? r.note + ' · ' : '') + r.reason;
      return '<tr class="' + (r.ok ? '' : 'row-ng') + '"><td>' + r.no + '</td><td class="mut">' + r.t + '</td><td>JIG ' + r.jig + ' · ô ' + r.slot + '</td>' +
        resultMetricCell(r.h, okH) + resultMetricCell(r.w, okW) +
        '<td><span class="badge ' + (r.ok ? 'badge-ok' : 'badge-ng') + '">' + (r.ok ? 'OK' : 'NG') + '</span></td>' +
        '<td class="mut">' + esc(note) + '</td></tr>';
    }).join('');
    els.fullBody.innerHTML = full;
    if (!list.length) els.resultsHint.textContent = 'Chưa có dữ liệu — bảng sẽ đầy dần khi máy chạy.';
    else if (list.length > 500) els.resultsHint.textContent = 'Đang hiển thị 500 kết quả mới nhất / tổng ' + list.length + ' kết quả. File CSV xuất đủ toàn bộ.';
    else els.resultsHint.textContent = 'Tổng ' + list.length + ' kết quả — mới nhất ở trên cùng. Nút “Xuất CSV” xuất toàn bộ danh sách.';
  }
  function addLog(kind, msg) {
    const entry = { t: hms(), kind, msg };
    S.logs.push(entry);
    if (S.logs.length > 400) S.logs.shift();
    const empty = els.log.querySelector('.log-empty');
    if (empty) empty.remove();
    const item = document.createElement('div');
    item.className = 'log-item ' + kind;
    const t = document.createElement('span'); t.className = 't'; t.textContent = entry.t;
    const m = document.createElement('span'); m.className = 'm'; m.textContent = msg;
    item.appendChild(t); item.appendChild(m);
    els.log.prepend(item);
    while (els.log.children.length > 180) els.log.lastElementChild.remove();
  }

  // ---------- Bảng I/O ----------
  const IO_IN = [
    { addr: 'P0000', name: 'EMG', desc: 'Dừng khẩn cấp — chốt khi nhấn nút EMG', color: 'red', get: () => S.emgPressed },
    { addr: 'P0001', name: 'START', desc: 'Nút START — xung khi nhấn', get: () => nowMs() < S.startPulseUntil },
    { addr: 'P0002', name: 'STOP', desc: 'Nút STOP — xung khi nhấn', color: 'amber', get: () => nowMs() < S.stopPulseUntil },
    { addr: 'P0003', name: 'AREA_SENSOR', desc: 'Cảm biến vùng nguy hiểm BWP20-08 — bị che', color: 'amber', get: () => S.areaBlocked },
    { addr: 'P0004', name: 'JIG1_PRODUCT', desc: 'JIG 1 đang ở trạm CẤP HÀNG và có sản phẩm', get: () => jigHasProductAtLoad(1) },
    { addr: 'P0005', name: 'JIG2_PRODUCT', desc: 'Không dùng trong chu trình một khay mô phỏng', get: () => jigHasProductAtLoad(2) },
    { addr: 'P0006', name: 'UNLD_CYL_UP', desc: 'Xi lanh gắp NG ở vị trí trên', get: () => S.head.cyl === 'UP' },
    { addr: 'P0007', name: 'UNLD_CYL_DN', desc: 'Xi lanh gắp NG ở vị trí dưới', get: () => S.head.cyl === 'DN' },
    { addr: 'P0008', name: 'GRIP_PRODUCT', desc: 'Tay gắp đang kẹp sản phẩm NG', get: () => S.head.grip },
    { addr: 'P0009', name: 'SPARE', desc: 'Dự phòng', get: () => false },
    { addr: 'P000A', name: 'SPARE', desc: 'Dự phòng', get: () => false },
    { addr: 'P000B', name: 'SPARE', desc: 'Dự phòng', get: () => false },
    { addr: 'P000C', name: 'SPARE', desc: 'Dự phòng', get: () => false },
    { addr: 'P000D', name: 'SPARE', desc: 'Dự phòng', get: () => false },
    { addr: 'P000E', name: 'SPARE', desc: 'Dự phòng', get: () => false },
    { addr: 'P000F', name: 'SPARE', desc: 'Dự phòng', get: () => false }
  ];
  const IO_OUT = [
    { addr: 'Y0000', name: 'RUN_LAMP', desc: 'Đèn / cờ máy đang chạy', get: () => S.state === 'RUNNING' ? 1 : 0 },
    { addr: 'Y0001', name: 'TOWER_GREEN', desc: 'Tháp đèn — xanh (đang chạy)', color: 'green', get: () => S.state === 'RUNNING' ? 1 : 0 },
    { addr: 'Y0002', name: 'TOWER_YELLOW', desc: 'Tháp đèn — vàng (chờ / tạm dừng)', color: 'amber', get: () => (S.state === 'IDLE' || S.state === 'PAUSED') ? 1 : 0 },
    { addr: 'Y0003', name: 'TOWER_RED', desc: 'Tháp đèn — đỏ (lỗi / dừng khẩn)', color: 'red', get: () => (S.state === 'FAULT' || S.state === 'ESTOP') ? 1 : 0 },
    { addr: 'Y0004', name: 'JIG_SERVO_MOVE', desc: 'Servo MOVE JIG đang di chuyển jig', color: 'cyan', get: () => S.jigMoving ? 1 : 0 },
    { addr: 'Y0005', name: 'GANTRY_X_MOVE', desc: 'Trục ngang gantry đang di chuyển đầu camera', color: 'cyan', get: () => S.gantryMoving ? 1 : 0 },
    { addr: 'Y0006', name: 'CAM1_TRIG', desc: 'Xung trigger Camera 1', color: 'cyan', get: () => nowMs() < S.camTrigUntil[0] ? 1 : 0 },
    { addr: 'Y0007', name: 'CAM2_TRIG', desc: 'Xung trigger Camera 2', color: 'cyan', get: () => nowMs() < S.camTrigUntil[1] ? 1 : 0 },
    { addr: 'Y0008', name: 'RING1', desc: 'Đèn ring 1 (MV-LCDS-H-30-30-W)', color: 'amber', get: () => S.head.l1 ? 1 : 0 },
    { addr: 'Y0009', name: 'RING2', desc: 'Đèn ring 2 (MV-LCDS-H-30-30-W)', color: 'amber', get: () => S.head.l2 ? 1 : 0 },
    { addr: 'Y000A', name: 'UNLD_DN', desc: 'Van hạ xi lanh gắp NG (SMC MXQ12-30A-A93)', color: 'cyan', get: () => S.head.cyl === 'DN' ? 1 : 0 },
    { addr: 'Y000B', name: 'GRIP_NG', desc: 'Van kẹp tay gắp NG (SMC MHZ2-10SK-M9N)', color: 'cyan', get: () => S.head.grip ? 1 : 0 },
    { addr: 'Y000C', name: 'PC_PLC_TRIGGER', desc: 'PC xác nhận đã nhận trigger từ PLC', color: 'cyan', get: () => nowMs() < S.plcTriggerUntil ? 1 : 0 },
    { addr: 'D0000', name: 'VISION_RESULT_1', desc: 'Kết quả Camera 1: 0 chờ · 1 OK · 2 NG', reg: true, get: () => S.visionRes[0] },
    { addr: 'D0001', name: 'VISION_RESULT_2', desc: 'Kết quả Camera 2: 0 chờ · 1 OK · 2 NG', reg: true, get: () => S.visionRes[1] },
    { addr: 'D0002', name: 'TRIGGER_INDEX', desc: 'Bộ đếm sản phẩm đã trigger Vision', reg: true, get: () => S.triggerIndex }
  ];
  const ioInUi = [], ioOutUi = [];

  function buildIOTables() {
    $('#ioInTable tbody').innerHTML = IO_IN.map((d, i) =>
      '<tr><td><b>' + d.addr + '</b></td><td><b>' + esc(d.name) + '</b></td><td class="mut">' + esc(d.desc) +
      '</td><td class="num"><span class="led" id="inLed' + i + '"></span></td><td class="num io-val" id="inVal' + i + '">0</td></tr>'
    ).join('');
    $('#ioOutTable tbody').innerHTML = IO_OUT.map((d, i) =>
      '<tr><td><b>' + d.addr + '</b> <span class="mut">' + esc(d.name) + '</span></td><td class="mut">' + esc(d.desc) +
      '</td><td class="num"><span class="led" id="outLed' + i + '"></span></td><td class="num io-val" id="outVal' + i + '">0</td></tr>'
    ).join('');
    for (let i = 0; i < IO_IN.length; i++) ioInUi.push({ led: $('#inLed' + i), val: $('#inVal' + i) });
    for (let i = 0; i < IO_OUT.length; i++) ioOutUi.push({ led: $('#outLed' + i), val: $('#outVal' + i) });
  }
  function setIoRow(ui, def, raw) {
    const on = !!raw;
    ui.led.className = 'led' + (on ? ' on' : '') + (on && def.color ? ' ' + def.color : '');
    ui.val.textContent = def.reg ? String(raw) : (on ? '1' : '0');
    ui.val.classList.toggle('hi', on);
  }
  function updateIoUI() {
    for (let i = 0; i < IO_IN.length; i++) setIoRow(ioInUi[i], IO_IN[i], IO_IN[i].get());
    for (let i = 0; i < IO_OUT.length; i++) setIoRow(ioOutUi[i], IO_OUT[i], IO_OUT[i].get());
  }
  function jigHasProductAtLoad(id) {
    if (S.jigMoving) return false;
    const jig = S.jigs[id - 1];
    if (!jig || !jig.present || jig.carry !== 0 || jig.station !== 'LOAD') return false;
    return jig.products.some((p) => p && (p.state === 'raw' || p.state === 'ok' || p.state === 'ng'));
  }

  function renderAll() {
    applyStateUI();
    applyTower();
    renderJigs();
    renderHead();
    paintNgTray();
    renderCounters();
    updateIoUI();
  }

  // ============================================================
  // 7. Điều khiển mô phỏng: START / STOP / RESET / EMG / sự cố
  // ============================================================
  class RunAbort extends Error {}
  let runGen = 0;

  // Đồng hồ mô phỏng: chỉ trôi khi RUNNING, dừng khi PAUSED; hủy khi đổi thế hệ (reset/fault/estop).
  function simDelay(ms, gen, onFrame) {
    return new Promise((resolve, reject) => {
      let remain = ms;
      let last = performance.now();
      function frame(now) {
        if (gen !== runGen || S.state === 'ESTOP' || S.state === 'FAULT') { reject(new RunAbort()); return; }
        let dt = now - last;
        last = now;
        if (dt > 100) dt = 100;                      // tránh nhảy vọt khi tab bị ẩn
        if (S.state === 'RUNNING') {
          remain -= dt * S.speed;
          if (onFrame) onFrame(clamp(1 - Math.max(remain, 0) / ms, 0, 1));
        }
        if (remain <= 0) { if (onFrame) onFrame(1); resolve(); }
        else requestAnimationFrame(frame);
      }
      requestAnimationFrame(frame);
    });
  }
  function simWait(ms, gen) { return simDelay(ms, gen, null); }
  function simTween(ms, gen, fn) { return simDelay(ms, gen, fn); }

  function emptyJigProducts() { return Array.from({ length: POCKET_COUNT }, emptyProduct); }
  function resetJigs() {
    for (const jig of S.jigs) {
      jig.station = 'LOAD';
      jig.x = STATION_X.LOAD;
      jig.present = false;
      jig.carry = 0;
      jig.scanIdx = -1;
      jig.products = emptyJigProducts();
    }
  }
  function stopMotionVisuals() {
    S.jigMoving = false;
    S.gantryMoving = false;
    S.scanJigId = null;
    for (const j of S.jigs) j.scanIdx = -1;
    S.head.z = 0;
    S.head.l1 = false; S.head.l2 = false;
    S.head.grip = false; S.head.holding = null; S.head.cyl = 'UP';
    S.head.laneY = 0;
    S.activeJig = null;
  }

  function doFault(code, msg) {
    if (S.state === 'ESTOP' || S.state === 'FAULT') return;
    runGen++;
    S.state = 'FAULT';
    S.fault = { code, msg };
    S.pausedStep = null;
    stopMotionVisuals();
    drawAllIdle();
    setStep('LỖI · ' + code, msg);
    setNotice('LỖI ' + code + ': ' + msg + '. Khắc phục nguyên nhân rồi nhấn RESET để khôi phục.', 'err');
    addLog('err', 'LỖI ' + code + ': ' + msg);
    renderAll();
  }

  function resetMachine(reason) {
    const wasState = S.state;
    runGen++;
    S.state = 'IDLE';
    S.fault = null; S.pausedStep = null; S.activeJig = null; S.scanJigId = null; S.cycleStartSim = null;
    S.triggerIndex = 0; S.visionRes = [0, 0]; S.plcTriggerUntil = 0; S.camTrigUntil = [0, 0];
    S.head = { x: 420, z: 0, laneY: 0, l1: false, l2: false, grip: false, holding: null, cyl: 'UP' };
    S.ngTray = [null, null, null, null, null, null];
    S.ngTransfer = 0;
    S.ngPresent = true;
    stopMotionVisuals();
    resetJigs();
    drawAllIdle();
    setStep('SẴN SÀNG', 'Máy ở trạng thái đầu — nhấn START (P0001) để bắt đầu');
    renderAll();
    addLog('cmd', reason + ' (' + wasState + ' → IDLE): đưa máy về trạng thái đầu. Gá phía trước đang trống, chờ người vận hành đặt khay.');
    setNotice('Đã RESET về trạng thái đầu. Nhấn START để chạy chu trình mới.', '');
  }

  function handleStart() {
    S.startPulseUntil = nowMs() + 240;
    if (S.state === 'RUNNING') {
      setNotice('Máy đang chạy — START bị bỏ qua.', '');
      updateIoUI();
      return;
    }
    if (S.state === 'ESTOP') {
      addLog('warn', 'START bị từ chối: máy đang ở ESTOP — nhả EMG và RESET trước.');
      setNotice('Đang dừng khẩn cấp (ESTOP). Nhả EMG rồi nhấn RESET trước khi START.', 'err');
      updateIoUI();
      return;
    }
    if (S.state === 'FAULT') {
      addLog('warn', 'START bị từ chối: máy đang báo lỗi — cần RESET trước.');
      setNotice('Máy đang báo lỗi (FAULT). Khắc phục nguyên nhân và nhấn RESET trước khi START.', 'err');
      updateIoUI();
      return;
    }
    if (S.areaBlocked) {
      addLog('warn', 'START bị từ chối: AREA_SENSOR (P0003) đang bị che.');
      doFault('AREA_SENSOR', 'Không thể START: vùng nguy hiểm đang bị che (AREA_SENSOR P0003)');
      return;
    }
    if (S.state === 'PAUSED') {
      S.state = 'RUNNING';
      if (S.pausedStep) { setStep(S.pausedStep.code, S.pausedStep.text); S.pausedStep = null; }
      addLog('cmd', 'START (P0001): chạy tiếp sau STOP.');
      setNotice('Đã chạy tiếp chu trình mô phỏng.', 'ok');
      renderAll();
      return;
    }
    // IDLE → bắt đầu chu trình mới
    runGen++;
    S.state = 'RUNNING';
    S.fault = null; S.pausedStep = null;
    S.cycleStartSim = Date.now();
    addLog('cmd', 'START (P0001): bắt đầu chu trình tự động (mô phỏng).');
    setNotice('Máy đang chạy chu trình mô phỏng. Nhấn STOP để tạm dừng hoặc EMG để dừng khẩn cấp.', 'ok');
    renderAll();
    runCycle(runGen);
  }

  function handleStop() {
    S.stopPulseUntil = nowMs() + 240;
    if (S.state === 'RUNNING') {
      S.pausedStep = { code: S.stepCode, text: S.stepText };
      S.state = 'PAUSED';
      setStep('TẠM DỪNG', 'STOP (P0002) — máy tạm dừng, giữ nguyên tiến độ. Nhấn START để chạy tiếp.');
      addLog('cmd', 'STOP (P0002): tạm dừng, giữ nguyên tiến độ.');
      setNotice('Đã tạm dừng (PAUSED). Nhấn START để chạy tiếp hoặc RESET để về trạng thái đầu.', 'warn');
      renderAll();
    } else {
      addLog('cmd', 'STOP (P0002) được nhấn nhưng máy không ở trạng thái RUNNING.');
      updateIoUI();
    }
  }

  function handleReset() {
    if (S.emgPressed) {
      addLog('warn', 'RESET bị từ chối: EMG (P0000) đang bị nhấn.');
      setNotice('Chưa thể RESET: nút EMG (P0000) đang bị nhấn. Nhả EMG trước.', 'err');
      return;
    }
    if (S.areaBlocked) {
      addLog('warn', 'RESET bị từ chối: AREA_SENSOR (P0003) đang bị che.');
      setNotice('Chưa thể RESET: AREA_SENSOR (P0003) đang bị che. Bỏ che trước.', 'err');
      return;
    }
    resetMachine('RESET');
  }

  function handleEmg() {
    S.emgPressed = !S.emgPressed;
    if (S.emgPressed) {
      runGen++;
      S.state = 'ESTOP';
      S.pausedStep = null;
      S.fault = { code: 'EMG', msg: 'Dừng khẩn cấp — EMG (P0000) đang tác động' };
      stopMotionVisuals();
      drawAllIdle();
      setStep('DỪNG KHẨN CẤP', 'EMG (P0000) đang tác động — mọi chuyển động đã dừng (mô phỏng).');
      setNotice('EMG đang tác động: máy dừng khẩn cấp (ESTOP). Nhả nút EMG rồi nhấn RESET để khôi phục.', 'err');
      addLog('err', 'EMG (P0000) được nhấn: dừng khẩn cấp, cắt chuyển động (mô phỏng).');
      renderAll();
    } else if (S.state === 'ESTOP') {
      S.fault = { code: 'EMG_RELEASED', msg: 'EMG đã nhả — chờ RESET' };
      setStep('CHỜ RESET', 'EMG (P0000) đã nhả — máy vẫn ở ESTOP, nhấn RESET để khôi phục.');
      setNotice('Đã nhả EMG. Máy vẫn ở trạng thái ESTOP — nhấn RESET để khôi phục.', 'warn');
      addLog('warn', 'EMG (P0000) đã nhả: vẫn giữ ESTOP, cần RESET.');
      renderAll();
    } else {
      renderAll();
    }
  }

  function handleArea() {
    S.areaBlocked = !S.areaBlocked;
    if (S.areaBlocked) {
      addLog('warn', 'AREA_SENSOR (P0003): vùng nguy hiểm bị che.');
      if (S.state === 'RUNNING' || S.state === 'PAUSED') {
        doFault('AREA_SENSOR', 'Vùng nguy hiểm bị che trong lúc máy chạy (AREA_SENSOR P0003)');
      } else {
        setNotice(S.state === 'IDLE'
          ? 'AREA_SENSOR (P0003) đang bị che. Nếu START, mô phỏng sẽ báo lỗi AREA_SENSOR; bỏ che trước khi chạy.'
          : 'AREA_SENSOR vẫn đang bị che — cần bỏ che rồi RESET.', S.state === 'IDLE' ? 'warn' : 'err');
        renderAll();
      }
    } else {
      addLog('cmd', 'AREA_SENSOR (P0003): đã bỏ che.');
      if (S.state === 'FAULT' && S.fault && S.fault.code === 'AREA_SENSOR') {
        setNotice('Đã bỏ che AREA_SENSOR. Nhấn RESET để khôi phục.', 'warn');
      } else if (S.state === 'IDLE') {
        setNotice('Đã bỏ che AREA_SENSOR. Sẵn sàng START.', '');
      } else if (S.state === 'RUNNING') {
        setNotice('Máy đang chạy chu trình mô phỏng.', 'ok');
      }
      renderAll();
    }
  }

  function handleCam2Toggle() {
    S.cam2Down = !S.cam2Down;
    if (S.cam2Down) {
      addLog('warn', 'CAMERA 2 bị ngắt kết nối (mô phỏng). Chu kỳ sẽ báo lỗi ở lần chụp Camera 2 kế tiếp.');
      setNotice(S.state === 'RUNNING'
        ? 'Camera 2 mất kết nối (mô phỏng) — chu kỳ sẽ dừng và báo lỗi ở lần chụp Camera 2 kế tiếp.'
        : 'Camera 2 mất kết nối (mô phỏng).', S.state === 'RUNNING' ? 'warn' : '');
      if (S.state !== 'RUNNING') drawCamIdle(2);
    } else {
      addLog('cmd', 'CAMERA 2 đã kết nối lại (mô phỏng).');
      if (S.state === 'FAULT' && S.fault && S.fault.code === 'CAMERA_2') {
        setNotice('Camera 2 đã kết nối lại. Nhấn RESET để khôi phục.', 'warn');
      } else if (S.state === 'IDLE') {
        setNotice('Camera 2 đã kết nối lại. Sẵn sàng START.', '');
      } else if (S.state === 'RUNNING' || S.state === 'PAUSED') {
        setNotice('Camera 2 đã kết nối lại (mô phỏng).', '');
      }
      if (S.state === 'IDLE' || S.state === 'PAUSED') drawCamIdle(2);
    }
    renderAll();
  }

  // ============================================================
  // 8. Trình tự mô phỏng (minh họa — không phải trình tự PLC thật)
  // ============================================================
  function recordResult(jig, idx, p, ev) {
    const r = {
      no: S.nextNo++, t: hms(), jig: jig.id, slot: idx + 1,
      h: p.h, w: p.w, ok: ev.ok, reason: ev.reason, note: S.dryRun ? 'Dry run' : ''
    };
    S.results.push(r);
    S.stats.total++;
    if (ev.ok) S.stats.ok++; else S.stats.ng++;
    renderResults();
    renderCounters();
    addLog(ev.ok ? 'ok' : 'ng',
      'JIG ' + jig.id + ' · ô ' + (idx + 1) + ': H = ' + fmt2(p.h) + ' mm, W = ' + fmt2(p.w) + ' mm → ' +
      (ev.ok ? 'OK' : 'NG (' + ev.reason + ')'));
  }

  async function moveJig(gen, jig, station, label) {
    const from = jig.x, to = STATION_X[station];
    S.jigMoving = true;
    setStep('CHUYỂN KHAY', label);
    updateIoUI();
    await simTween(1200, gen, (k) => {
      jig.x = from + (to - from) * ease(k);
      renderJig(jig);
    });
    S.jigMoving = false;
    jig.x = to;
    jig.station = station;
    renderJig(jig);
    updateIoUI();
  }

  function carryTray(gen, placing, draw) {
    return simTween(3000, gen, (k) => draw(placing ? 1 - ease(k) : ease(k)));
  }

  function moveHead(gen, tx, tz, laneY, duration) {
    const h = S.head;
    const sx = h.x, sz = h.z, sl = h.laneY;
    if (Math.abs(tx - sx) > 0.5) { S.gantryMoving = true; updateIoUI(); }
    return simTween(duration, gen, (k) => {
      const e = ease(k);
      h.x = sx + (tx - sx) * e;
      h.z = sz + (tz - sz) * e;
      h.laneY = sl + (laneY - sl) * e;
      renderHead();
    }).then(() => {
      h.x = tx; h.z = tz; h.laneY = laneY;
      S.gantryMoving = false;
      renderHead();
      updateIoUI();
    });
  }

  async function loadJig(gen, jig) {
    setActiveJig(jig);
    jig.products = makeProducts();
    jig.scanIdx = -1;
    jig.present = true;
    jig.carry = 1;
    setStep('ĐẶT KHAY', 'Người vận hành đưa khay đã có sản phẩm từ bàn đặt vào gá phía trước');
    renderJig(jig);
    await carryTray(gen, true, (carry) => {
      jig.carry = carry;
      renderJig(jig);
    });
    const n = jig.products.filter((p) => p.state === 'raw').length;
    addLog('cmd', 'Khay đã đặt vào gá: ' + n + '/' + POCKET_COUNT + ' ô có sản phẩm.');
    updateIoUI();
    await simWait(550, gen);
    setActiveJig(null);
  }

  async function replaceNgTray(gen) {
    await moveHead(gen, STATION_X.INSPECT, 0, 0, 450);
    const draw = (carry) => {
      S.ngTransfer = carry;
      paintNgTray();
    };
    setStep('LẤY KHAY NG', 'Khay NG đầy — người vận hành lấy nguyên khay đầy ra ngoài');
    await carryTray(gen, false, draw);
    S.ngPresent = false;
    paintNgTray();
    await simWait(700, gen);
    S.ngTray.fill(null);
    S.ngPresent = true;
    setStep('ĐẶT KHAY NG', 'Người vận hành đưa khay NG trống vào vị trí nhận hàng');
    await carryTray(gen, true, draw);
    addLog('cmd', 'Người vận hành đã thay khay NG.');
  }

  async function inspectJig(gen, jig) {
    setActiveJig(jig);
    S.visionRes = [0, 0];
    const cargo = [];
    for (let i = 0; i < POCKET_COUNT; i++) {
      const p = jig.products[i];
      if (p && (p.state === 'raw' || p.state === 'ok' || p.state === 'ng')) cargo.push(i);
    }
    if (!cargo.length) {
      setStep('KIỂM TRA', 'JIG ' + jig.id + ' không có sản phẩm — bỏ qua kiểm tra');
      addLog('warn', 'JIG ' + jig.id + ' không có sản phẩm tại trạm INSPECT — bỏ qua kiểm tra.');
      await simWait(250, gen);
      S.stats.jigs++;
      renderCounters();
      setActiveJig(null);
      return;
    }
    setStep('KIỂM TRA', 'JIG ' + jig.id + ' — bắt đầu kiểm tra Vision (' + cargo.length + ' sản phẩm)');
    addLog('cmd', 'Bắt đầu kiểm tra JIG ' + jig.id + ' tại trạm INSPECT: ' + cargo.length + ' sản phẩm.');

    for (const i of cargo) {
      const p = jig.products[i];
      const px = STATION_X.INSPECT + POCKET_DX[i];
      setScan(jig, i);

      // ----- Camera 1: đo H -----
      setStep('KIỂM TRA', 'JIG ' + jig.id + ' · ô ' + (i + 1) + '/' + POCKET_COUNT + ' — căn Camera 1 tới ô, hạ đầu trượt');
      await moveHead(gen, px + 27, 0, jig.laneY, 170);
      await moveHead(gen, px + 27, 1, jig.laneY, 110);
      const ms1 = 112 + Math.random() * 48;
      S.head.l1 = true; S.head.l2 = false;
      S.camTrigUntil[0] = nowMs() + 280; S.plcTriggerUntil = nowMs() + 150;
      S.triggerIndex = S.triggerIndex >= 999 ? 1 : S.triggerIndex + 1;
      S.visionRes = [0, 0];
      renderHead(); updateIoUI();
      setCamBusy(1, jig.id, i);
      drawCamCapture(1, p, i, jig.id, ms1);
      flashCam(1);
      setStep('KIỂM TRA', 'JIG ' + jig.id + ' · ô ' + (i + 1) + '/' + POCKET_COUNT + ' — Camera 1 đang chụp & đo H (' + fmt2(p.h) + ' mm)');
      await simWait(330, gen);
      S.head.l1 = false; renderHead();
      const okH = Math.abs(p.h - VISION.H.spec) <= VISION.H.tol + 1e-9;
      S.visionRes[0] = okH ? 1 : 2;
      setCamResult(1, p, i, jig.id, ms1);
      updateIoUI();

      // ----- Camera 2: đo W -----
      setStep('KIỂM TRA', 'JIG ' + jig.id + ' · ô ' + (i + 1) + '/' + POCKET_COUNT + ' — dịch đầu trượt sang Camera 2, đo W');
      await moveHead(gen, px - 27, 1, jig.laneY, 170);
      const ms2 = 120 + Math.random() * 52;
      S.head.l2 = true; S.head.l1 = false;
      S.camTrigUntil[1] = nowMs() + 280;
      renderHead(); updateIoUI();
      if (S.cam2Down) {
        setCamBadge(2, 'off', 'MẤT KẾT NỐI');
        cam[2].info.textContent = 'JIG ' + jig.id + ' · ô ' + (i + 1) + '/' + POCKET_COUNT + ' — không nhận được ảnh';
        cam[2].ms.textContent = '— ms';
        drawCamIdle(2);
        doFault('CAMERA_2', 'Mất kết nối Camera 2 khi chụp JIG ' + jig.id + ' · ô ' + (i + 1) + ' — chu trình dừng, chờ RESET');
        throw new RunAbort();
      }
      setCamBusy(2, jig.id, i);
      drawCamCapture(2, p, i, jig.id, ms2);
      flashCam(2);
      setStep('KIỂM TRA', 'JIG ' + jig.id + ' · ô ' + (i + 1) + '/' + POCKET_COUNT + ' — Camera 2 đang chụp & đo W (' + fmt2(p.w) + ' mm)');
      await simWait(330, gen);
      S.head.l2 = false; renderHead();
      const okW = Math.abs(p.w - VISION.W.spec) <= VISION.W.tol + 1e-9;
      S.visionRes[1] = okW ? 1 : 2;
      setCamResult(2, p, i, jig.id, ms2);
      updateIoUI();

      // ----- Đánh giá tổng hợp -----
      setScan(jig, -1);
      await moveHead(gen, px - 27, 0, jig.laneY, 100);
      const ev = evaluate(p);
      p.state = ev.ok ? 'ok' : 'ng';
      p.reason = ev.reason;
      recordResult(jig, i, p, ev);
      renderJig(jig);
      await simWait(90, gen);
    }

    // ----- Tách sản phẩm NG vào khay NG -----
    const ngList = [];
    for (let i = 0; i < POCKET_COUNT; i++) {
      const p = jig.products[i];
      if (p && p.state === 'ng') ngList.push(i);
    }
    if (!ngList.length) {
      addLog('ok', 'JIG ' + jig.id + ': không có sản phẩm NG — bỏ qua bước gắp.');
    } else {
      setStep('TÁCH NG', 'JIG ' + jig.id + ' — gắp ' + ngList.length + ' sản phẩm NG vào khay NG');
      addLog('warn', 'JIG ' + jig.id + ': ' + ngList.length + ' sản phẩm NG — bắt đầu tách vào khay NG.');
      for (const i of ngList) {
        if (S.ngTray.every(Boolean)) await replaceNgTray(gen);
        const p = jig.products[i];
        const px = STATION_X.INSPECT + POCKET_DX[i];
        setStep('TÁCH NG', 'JIG ' + jig.id + ' · ô ' + (i + 1) + ' — di chuyển đầu gắp tới sản phẩm NG');
        await moveHead(gen, px, 0, jig.laneY, 180);
        await moveHead(gen, px, 1, jig.laneY, 120);
        setStep('TÁCH NG', 'JIG ' + jig.id + ' · ô ' + (i + 1) + ' — hạ xi lanh (UNLD_CYL_DN) và kẹp (GRIP_PRODUCT)');
        S.head.cyl = 'DN'; updateIoUI();
        await simWait(140, gen);
        S.head.grip = true; renderHead(); updateIoUI();
        await simWait(150, gen);
        p.state = 'held';
        S.head.holding = { jig: jig.id, idx: i };
        renderJig(jig); renderHead();
        await simWait(140, gen);
        S.head.cyl = 'UP'; updateIoUI();
        setStep('TÁCH NG', 'JIG ' + jig.id + ' · ô ' + (i + 1) + ' — nâng xi lanh (UNLD_CYL_UP), mang tới khay NG');
        await moveHead(gen, px, 0, jig.laneY, 150);
        const slot = S.ngTray.findIndex((item) => !item);
        const ts = TRAY_SLOTS[slot];
        await moveHead(gen, ts.x, 0, 0, 320);
        await moveHead(gen, ts.x, 1, 0, 130);
        setStep('TÁCH NG', 'JIG ' + jig.id + ' · ô ' + (i + 1) + ' — nhả tay gắp, thả sản phẩm NG vào khay (ô ' + (slot + 1) + '/6)');
        S.head.grip = false; renderHead(); updateIoUI();
        await simWait(150, gen);
        S.ngTray[slot] = { jig: jig.id, idx: i };
        S.head.holding = null;
        p.state = 'removed';
        renderJig(jig); renderHead(); paintNgTray();
        await simWait(130, gen);
        S.head.cyl = 'UP'; updateIoUI();
        await moveHead(gen, ts.x, 0, 0, 140);
      }
      addLog('ok', 'JIG ' + jig.id + ': đã tách ' + ngList.length + ' sản phẩm NG vào khay NG (mô phỏng).');
    }

    S.stats.jigs++;
    renderCounters();
    setScan(jig, -1);
    setActiveJig(null);
    setStep('KIỂM TRA', 'JIG ' + jig.id + ' — hoàn tất kiểm tra');
  }

  async function unloadJig(gen, jig) {
    setActiveJig(jig);
    setStep('LẤY KHAY', 'Người vận hành lấy cả khay đã kiểm tra khỏi gá và mang ra phía trước');
    await carryTray(gen, false, (carry) => {
      jig.carry = carry;
      renderJig(jig);
    });
    const n = jig.products.filter((p) => p.state === 'ok').length;
    addLog('cmd', 'Đã lấy nguyên khay ra khỏi gá: ' + n + ' sản phẩm OK còn trên khay.');
    setActiveJig(null);
    jig.present = false;
    renderJig(jig);
    await simWait(700, gen);
  }

  async function cycleOnce(gen) {
    const started = nowMs();
    const jig = S.jigs[0];
    await loadJig(gen, jig);
    await moveJig(gen, jig, 'INSPECT', 'Ray Y đưa khay đã đặt vào vùng kiểm tra');
    await inspectJig(gen, jig);
    await moveHead(gen, STATION_X.INSPECT, 0, 0, 300);
    await moveJig(gen, jig, 'LOAD', 'Ray Y trả nguyên khay về gá phía trước');
    await unloadJig(gen, jig);

    S.stats.lastCycleMs = Math.round((nowMs() - started) * S.speed);
    renderCounters();
    addLog('ok', 'Hoàn tất một khay — tổng ' + S.stats.total + ' SP: ' + S.stats.ok + ' OK / ' + S.stats.ng + ' NG.');
  }

  async function runCycle(gen) {
    try {
      while (gen === runGen) await cycleOnce(gen);
    } catch (err) {
      if (!(err instanceof RunAbort)) {
        console.error(err);
        doFault('SIM_ERROR', 'Lỗi nội bộ mô phỏng: ' + (err && err.message ? err.message : String(err)));
      }
    }
  }

  // ============================================================
  // 9. Gắn sự kiện giao diện & khởi tạo
  // ============================================================
  function switchTab(name) {
    $$('.tab').forEach((t) => {
      const on = t.dataset.tab === name;
      t.classList.toggle('active', on);
      t.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    $$('.tab-pane').forEach((p) => p.classList.toggle('active', p.id === 'tab-' + name));
  }
  function csvCell(v) {
    const s = v == null ? '' : String(v);
    return '"' + s.replace(/"/g, '""') + '"';
  }
  function exportCsv() {
    const head = ['STT', 'Thoi_gian', 'Jig', 'O', 'H_mm', 'W_mm', 'Spec_H_mm', 'Tol_H_mm', 'Spec_W_mm', 'Tol_W_mm', 'Ket_qua', 'Ghi_chu'];
    const lines = [head.map(csvCell).join(',')];
    for (const r of S.results) {
      const ghiChu = r.ok ? (r.note || (r.reason ? '' : 'Trong dung sai')) : ((r.note ? r.note + '; ' : '') + r.reason);
      lines.push([
        r.no, r.t, 'JIG ' + r.jig, r.slot, fmt2(r.h), fmt2(r.w),
        fmt2(VISION.H.spec), fmt2(VISION.H.tol), fmt2(VISION.W.spec), fmt2(VISION.W.tol),
        r.ok ? 'OK' : 'NG', ghiChu
      ].map(csvCell).join(','));
    }
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const d = new Date();
    const fname = 'HOYEON-2611010-ket-qua-' + d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()) + '-' +
      pad2(d.getHours()) + pad2(d.getMinutes()) + pad2(d.getSeconds()) + '.csv';
    const a = document.createElement('a');
    a.href = url; a.download = fname;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    addLog('cmd', 'Đã xuất CSV: ' + fname + ' (' + S.results.length + ' dòng kết quả, kèm BOM UTF-8 để mở bằng Excel).');
  }
  function closeLightbox() {
    els.lightbox.classList.remove('open');
    els.lightboxImg.removeAttribute('src');
    els.lightboxCap.textContent = '';
  }

  function bindUI() {
    const viewButtons = $$('.machine-views button');
    const views = [motionView, $('#machine')];
    viewButtons.forEach((button, index) => button.addEventListener('click', () => {
      viewButtons.forEach((item, i) => item.setAttribute('aria-pressed', String(i === index)));
      views.forEach((view, i) => view.toggleAttribute('hidden', i !== index));
    }));
    els.btnStart.addEventListener('click', handleStart);
    els.btnStop.addEventListener('click', handleStop);
    els.btnReset.addEventListener('click', handleReset);
    els.btnEmg.addEventListener('click', handleEmg);
    els.btnArea.addEventListener('click', handleArea);
    els.btnCam2Down.addEventListener('click', handleCam2Toggle);

    els.btnDry.addEventListener('click', () => {
      S.dryRun = !S.dryRun;
      addLog('cmd', 'Dry run: ' + (S.dryRun ? 'BẬT' : 'TẮT') + ' — áp dụng từ lần cấp jig kế tiếp.');
      setNotice(S.dryRun
        ? 'Dry run đang BẬT: jig cấp mới sẽ luôn cho kết quả OK và bỏ qua bước gắp NG.'
        : 'Dry run đã TẮT: jig cấp mới sẽ sinh sản phẩm NG theo tỷ lệ đã đặt.', S.dryRun ? 'warn' : '');
      renderAll();
    });

    els.rngSpeed.addEventListener('input', () => {
      S.speed = parseFloat(els.rngSpeed.value) || 1;
      applyStateUI();
    });
    els.rngSpeed.addEventListener('change', () => {
      addLog('cmd', 'Tốc độ mô phỏng: ×' + S.speed.toFixed(1) + '.');
    });

    els.rngNg.addEventListener('input', () => {
      S.ngRate = parseInt(els.rngNg.value, 10) || 0;
      applyStateUI();
    });
    els.rngNg.addEventListener('change', () => {
      addLog('cmd', 'Tỷ lệ NG đặt ' + S.ngRate + '% — áp dụng cho lần cấp jig kế tiếp.');
    });

    els.selPattern.addEventListener('change', () => {
      S.pattern = els.selPattern.value;
      addLog('cmd', 'Kiểu cấp sản phẩm: “' + els.selPattern.options[els.selPattern.selectedIndex].text + '” — áp dụng cho lần cấp jig kế tiếp.');
    });

    $('#btnClearCounters').addEventListener('click', () => {
      S.stats.ok = 0; S.stats.ng = 0; S.stats.total = 0; S.stats.jigs = 0; S.stats.lastCycleMs = null;
      renderCounters();
      addLog('cmd', 'Đã xóa bộ đếm sản lượng (bảng kết quả chi tiết vẫn giữ).');
      setNotice('Đã xóa bộ đếm. Bảng kết quả chi tiết vẫn được giữ — muốn xóa cả bảng, dùng “Xóa bảng & bộ đếm” ở tab Kết quả đo.', '');
    });
    $('#btnClearResults').addEventListener('click', () => {
      S.results = []; S.nextNo = 1;
      S.stats.ok = 0; S.stats.ng = 0; S.stats.total = 0; S.stats.jigs = 0; S.stats.lastCycleMs = null;
      S.triggerIndex = 0; S.visionRes = [0, 0];
      renderResults(); renderAll();
      addLog('cmd', 'Đã xóa bảng kết quả và toàn bộ bộ đếm.');
      setNotice('Đã xóa bảng kết quả và bộ đếm.', '');
    });
    $('#btnClearLog').addEventListener('click', () => {
      S.logs = [];
      els.log.innerHTML = '<div class="log-empty">Chưa có sự kiện.</div>';
    });
    $('#btnExport').addEventListener('click', exportCsv);
    $('#btnGoResults').addEventListener('click', () => { switchTab('ketqua'); window.scrollTo({ top: 0, behavior: 'smooth' }); });

    $$('.tab').forEach((t) => t.addEventListener('click', () => switchTab(t.dataset.tab)));

    $$('#gallery figure').forEach((fig) => {
      fig.addEventListener('click', () => {
        const img = fig.querySelector('img');
        els.lightboxImg.src = fig.dataset.src || '';
        els.lightboxImg.alt = img ? img.alt : '';
        els.lightboxCap.textContent = fig.dataset.cap || '';
        els.lightbox.classList.add('open');
      });
    });
    els.lightbox.addEventListener('click', closeLightbox);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && els.lightbox.classList.contains('open')) closeLightbox();
    });
  }

  function tickClock() { els.clock.textContent = hms(new Date()); }

  function init() {
    buildIOTables();
    resetJigs();
    drawAllIdle();
    renderResults();
    setStep('SẴN SÀNG', 'Máy ở trạng thái đầu — nhấn START (P0001) để bắt đầu');
    renderAll();
    bindUI();
    tickClock();
    setInterval(tickClock, 500);
    setInterval(updateIoUI, 90);
  }

  init();
})();
