(function () {
  'use strict';
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* Apparition au défilement */
  var rv = document.querySelectorAll('.rv, .hp-step');
  if ('IntersectionObserver' in window && !reduce) {
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
    }, { threshold: .15 });
    rv.forEach(function (n) { io.observe(n); });
  } else { rv.forEach(function (n) { n.classList.add('in'); }); }

  /* Compteurs */
  function count(el) {
    var end = parseFloat(el.getAttribute('data-n')), suf = el.getAttribute('data-s') || '';
    if (isNaN(end)) return;
    if (reduce) { el.textContent = end.toLocaleString('fr-FR') + suf; return; }
    var t0 = null, dur = 1600;
    function step(t) {
      if (!t0) t0 = t;
      var p = Math.min(1, (t - t0) / dur), v = Math.round(end * (1 - Math.pow(1 - p, 3)));
      el.textContent = v.toLocaleString('fr-FR') + suf;
      if (p < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }
  var cs = document.querySelectorAll('[data-n]');
  if ('IntersectionObserver' in window) {
    var io2 = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { count(e.target); io2.unobserve(e.target); } });
    }, { threshold: .4 });
    cs.forEach(function (n) { io2.observe(n); });
  } else { cs.forEach(count); }

  /* Réseau de points animé dans le bandeau principal */
  var cv = document.getElementById('hpNet');
  if (cv && cv.getContext && !reduce) {
    var cx = cv.getContext('2d'), W, H, pts = [], N;
    function size() {
      var r = cv.getBoundingClientRect(), d = Math.min(window.devicePixelRatio || 1, 2);
      W = r.width; H = r.height; cv.width = W * d; cv.height = H * d; cx.setTransform(d, 0, 0, d, 0, 0);
      N = Math.max(26, Math.min(70, Math.round(W / 22)));
      pts = [];
      for (var i = 0; i < N; i++) pts.push({ x: Math.random() * W, y: Math.random() * H, vx: (Math.random() - .5) * .35, vy: (Math.random() - .5) * .35, r: 1.2 + Math.random() * 1.8 });
    }
    function draw() {
      cx.clearRect(0, 0, W, H);
      for (var i = 0; i < N; i++) {
        var a = pts[i]; a.x += a.vx; a.y += a.vy;
        if (a.x < 0 || a.x > W) a.vx *= -1; if (a.y < 0 || a.y > H) a.vy *= -1;
        for (var j = i + 1; j < N; j++) {
          var b = pts[j], dx = a.x - b.x, dy = a.y - b.y, d = Math.sqrt(dx * dx + dy * dy);
          if (d < 130) { cx.strokeStyle = 'rgba(227,201,135,' + (0.28 * (1 - d / 130)) + ')'; cx.lineWidth = 1; cx.beginPath(); cx.moveTo(a.x, a.y); cx.lineTo(b.x, b.y); cx.stroke(); }
        }
        cx.fillStyle = 'rgba(255,255,255,.75)'; cx.beginPath(); cx.arc(a.x, a.y, a.r, 0, 6.2832); cx.fill();
      }
      raf = requestAnimationFrame(draw);
    }
    var raf; size(); draw();
    window.addEventListener('resize', function () { size(); });
    document.addEventListener('visibilitychange', function () { if (document.hidden) cancelAnimationFrame(raf); else draw(); });
  }
})();
