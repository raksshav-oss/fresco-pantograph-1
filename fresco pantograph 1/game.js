(() => {
  "use strict";

  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d");
  const progressValue = document.getElementById("progress-value");
  const progressFill = document.getElementById("progress-fill");
  const objectiveHint = document.getElementById("objective-hint");
  const completionToast = document.getElementById("completion-toast");
  const resetButton = document.getElementById("reset-button");
  const timerValue = document.getElementById("timer-value");
  const scoreValue = document.getElementById("score-value");
  const levelUnlockStatus = document.getElementById("level-unlock-status");
  const levelOverlay = document.getElementById("level-overlay");
  const completionCard = document.getElementById("completion-card");
  const levelTwoCard = document.getElementById("level-two-card");
  const completedTime = document.getElementById("completed-time");
  const completedScore = document.getElementById("completed-score");

  const W = 1280;
  const H = 720;
  const keys = new Set();
  const player = { x: 340, y: 0, vx: 0, vy: 0, facing: 1, grounded: true, crouching: false };
  const world = {
    progress: 0,
    time: 0,
    elapsed: 0,
    score: 0,
    finalScore: 0,
    started: false,
    completed: false,
    level2Unlocked: false,
    painted: false,
    strokes: [],
    currentStroke: null,
    targetCollision: false
  };
  const floorY = 598;
  const blueprintBounds = { x: 75, y: 444, width: 164, height: 80 };
  const wallBounds = { x: 374, y: 308, width: 164 * 3.26, height: 80 * 3.26 };
  const magnification = 3.26;
  const blueprintTracer = { x: blueprintBounds.x + blueprintBounds.width / 2, y: blueprintBounds.y + blueprintBounds.height / 2 };
  const blueprintDestination = { ...blueprintTracer };
  const pantographTarget = { x: wallBounds.x + wallBounds.width / 2, y: wallBounds.y + wallBounds.height / 2 };
  const pantographDestination = { ...pantographTarget };
  const traceCells = [];
  const tracePaths = createTracePaths();
  const totalTraceLength = traceCells.reduce((length, cell) => length + cell.length, 0);
  const lastTracePosition = { ...blueprintTracer };
  let tracedLength = 0;
  let jumpPressed = false;
  let pointerDown = false;
  let pointerIsOverWorkArea = false;
  let pixelRatio = 1;
  let lastTime = 0;

  function resize() {
    const rect = canvas.getBoundingClientRect();
    pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(rect.width * pixelRatio);
    canvas.height = Math.round(rect.height * pixelRatio);
    ctx.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
  }

  function roundedRect(x, y, width, height, radius, fill, stroke) {
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, radius);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.stroke(); }
  }

  function formatTime(seconds) {
    const minutes = Math.floor(seconds / 60);
    const remainingSeconds = Math.floor(seconds % 60);
    return `${String(minutes).padStart(2, "0")}:${String(remainingSeconds).padStart(2, "0")}`;
  }

  function hideLevelOverlay() {
    levelOverlay.classList.remove("visible");
    levelOverlay.hidden = true;
    completionCard.hidden = false;
    levelTwoCard.hidden = true;
  }

  function finishLevel() {
    world.completed = true;
    world.painted = true;
    world.level2Unlocked = true;
    const timeBonus = Math.max(0, 300 - Math.floor(world.elapsed)) * 5;
    world.finalScore = world.score + timeBonus;
    levelUnlockStatus.textContent = "UNLOCKED";
    completedTime.textContent = formatTime(world.elapsed);
    completedScore.textContent = String(world.finalScore).padStart(4, "0");
    scoreValue.textContent = String(world.finalScore).padStart(4, "0");
    completionToast.classList.add("visible");
    levelOverlay.hidden = false;
    levelOverlay.classList.add("visible");
  }

  function sampleLine(start, end, spacing) {
    const distance = Math.hypot(end.x - start.x, end.y - start.y);
    const steps = Math.max(1, Math.ceil(distance / spacing));
    return Array.from({ length: steps + 1 }, (_, index) => {
      const progress = index / steps;
      return {
        x: start.x + (end.x - start.x) * progress,
        y: start.y + (end.y - start.y) * progress
      };
    });
  }

  function sampleArc(center, radius, startAngle, endAngle, spacing) {
    const distance = Math.abs(endAngle - startAngle) * radius;
    const steps = Math.max(1, Math.ceil(distance / spacing));
    return Array.from({ length: steps + 1 }, (_, index) => {
      const angle = startAngle + (endAngle - startAngle) * index / steps;
      return { x: center.x + Math.cos(angle) * radius, y: center.y + Math.sin(angle) * radius };
    });
  }

  function addTracePath(points) {
    const cells = [];
    for (let index = 1; index < points.length; index++) {
      const start = points[index - 1];
      const end = points[index];
      const length = Math.hypot(end.x - start.x, end.y - start.y);
      if (length < .01) continue;
      const cell = {
        start,
        end,
        midpoint: { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 },
        length,
        covered: false
      };
      cells.push(cell);
      traceCells.push(cell);
    }
    return { points, cells };
  }

  function createTracePaths() {
    const center = { x: blueprintBounds.x + blueprintBounds.width / 2, y: blueprintBounds.y + 40 };
    const radius = 37;
    const paths = [
      addTracePath(sampleArc(center, radius, Math.PI, Math.PI * 2, 2.5)),
      addTracePath(sampleLine(
        { x: center.x - radius, y: center.y },
        { x: center.x + radius, y: center.y },
        2.5
      ))
    ];
    for (let index = 1; index < 6; index++) {
      const angle = Math.PI + Math.PI * index / 6;
      const endpoint = {
        x: center.x + Math.cos(angle) * radius,
        y: center.y + Math.sin(angle) * radius
      };
      paths.push(addTracePath(sampleLine(center, endpoint, 2.5)));
    }
    paths.push(addTracePath(sampleArc({ x: center.x, y: center.y - 20 }, 6, 0, Math.PI * 2, 2)));
    return paths;
  }

  function drawTraceGuides(scale, offsetX, offsetY, clip) {
    ctx.save();
    if (clip) {
      ctx.beginPath();
      ctx.rect(clip.x, clip.y, clip.width, clip.height);
      ctx.clip();
    }
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.setLineDash([3, 4]);
    ctx.strokeStyle = "rgba(227, 196, 137, .8)";
    ctx.lineWidth = scale === 1 ? 1.2 : 1.5;
    for (const path of tracePaths) {
      ctx.beginPath();
      path.points.forEach((point, index) => {
        const x = offsetX + point.x * scale;
        const y = offsetY + point.y * scale;
        if (index === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.strokeStyle = "rgba(250, 225, 175, .96)";
    ctx.lineWidth = scale === 1 ? 2 : 2.5;
    ctx.beginPath();
    for (const cell of traceCells) {
      if (!cell.covered) continue;
      ctx.moveTo(offsetX + cell.start.x * scale, offsetY + cell.start.y * scale);
      ctx.lineTo(offsetX + cell.end.x * scale, offsetY + cell.end.y * scale);
    }
    ctx.stroke();
    ctx.restore();
  }

  function distanceToSegment(point, start, end) {
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const lengthSquared = dx * dx + dy * dy;
    const projection = lengthSquared
      ? Math.max(0, Math.min(1, ((point.x - start.x) * dx + (point.y - start.y) * dy) / lengthSquared))
      : 0;
    return Math.hypot(point.x - (start.x + projection * dx), point.y - (start.y + projection * dy));
  }

  function traceSegment(start, end) {
    let collision = false;
    for (const cell of traceCells) {
      if (distanceToSegment(cell.midpoint, start, end) > 7) continue;
      collision = true;
      if (!cell.covered) {
        cell.covered = true;
        tracedLength += cell.length;
      }
    }
    return collision;
  }

  function drawBackground() {
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, "#738f94");
    sky.addColorStop(.52, "#c2b9a2");
    sky.addColorStop(1, "#786d59");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);

    const light = ctx.createRadialGradient(690, 130, 20, 690, 180, 600);
    light.addColorStop(0, "rgba(255,239,197,.45)");
    light.addColorStop(1, "rgba(255,239,197,0)");
    ctx.fillStyle = light;
    ctx.fillRect(0, 0, W, H);

    // The distant cupola and its ribs establish the Renaissance workshop setting.
    ctx.save();
    ctx.fillStyle = "#455d64";
    ctx.beginPath();
    ctx.ellipse(655, 239, 336, 205, 0, Math.PI, 0);
    ctx.fill();
    ctx.fillStyle = "#63797a";
    ctx.beginPath();
    ctx.ellipse(655, 236, 304, 181, 0, Math.PI, 0);
    ctx.fill();
    ctx.strokeStyle = "rgba(231,211,169,.35)";
    ctx.lineWidth = 3;
    for (let i = -5; i <= 5; i++) {
      ctx.beginPath();
      ctx.moveTo(655 + i * 22, 234);
      ctx.quadraticCurveTo(655 + i * 43, 82, 655 + i * 54, 57);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.ellipse(655, 236, 304, 181, 0, Math.PI, 0);
    ctx.stroke();
    ctx.fillStyle = "#394e55";
    ctx.fillRect(315, 231, 679, 40);
    ctx.fillStyle = "#b4a07b";
    ctx.fillRect(315, 264, 679, 9);
    ctx.restore();

    // Soft distant roofline behind the work area.
    ctx.fillStyle = "#7a7866";
    ctx.beginPath();
    ctx.moveTo(0, 363); ctx.lineTo(115, 306); ctx.lineTo(230, 363);
    ctx.lineTo(315, 327); ctx.lineTo(405, 365); ctx.lineTo(405, 493);
    ctx.lineTo(0, 493); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "rgba(224,208,169,.22)";
    for (let i = 0; i < 5; i++) {
      ctx.beginPath(); ctx.arc(65 + i * 63, 401, 16, Math.PI, 0); ctx.fill();
      ctx.fillRect(49 + i * 63, 401, 32, 52);
    }
    const haze = ctx.createLinearGradient(0, 330, 0, 515);
    haze.addColorStop(0, "rgba(237,218,178,.12)");
    haze.addColorStop(1, "rgba(237,218,178,0)");
    ctx.fillStyle = haze; ctx.fillRect(0, 330, W, 200);
  }

  function drawBlueprint() {
    const x = 63, y = 407, w = 185, h = 132;
    ctx.save();
    ctx.shadowColor = "rgba(23,31,34,.22)";
    ctx.shadowBlur = 12; ctx.shadowOffsetY = 5;
    roundedRect(x, y, w, h, 3, "#e4d7b8", "#f3e9d0");
    ctx.restore();
    ctx.fillStyle = "#344d5b";
    ctx.fillRect(x + 10, y + 10, w - 20, h - 20);
    ctx.strokeStyle = "rgba(227,208,159,.6)";
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 17, y + 17, w - 34, h - 34);
    ctx.fillStyle = "rgba(235,220,180,.7)";
    ctx.font = "9px 'DM Mono', monospace";
    ctx.fillText("CUPOLA · STUDY I", x + 20, y + 28);
    ctx.strokeStyle = "#ddc797";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(x + 92, y + 79, 37, Math.PI, 0);
    ctx.stroke();
    for (let i = -3; i <= 3; i++) {
      ctx.beginPath();
      ctx.moveTo(x + 92 + i * 5, y + 78);
      ctx.lineTo(x + 92 + i * 10, y + 43);
      ctx.stroke();
    }
    ctx.beginPath(); ctx.moveTo(x + 55, y + 80); ctx.lineTo(x + 129, y + 80); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x + 92, y + 41); ctx.lineTo(x + 92, y + 116); ctx.stroke();
    ctx.fillStyle = "rgba(235,220,180,.72)";
    ctx.font = "7px 'DM Mono', monospace";
    ctx.fillText(`TRACE HERE · ${magnification.toFixed(2)}×`, x + 20, y + 39);
    drawTraceGuides(1, 0, 0);
    ctx.strokeStyle = "rgba(237,205,137,.75)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(blueprintTracer.x, blueprintTracer.y, 6, 0, Math.PI * 2);
    ctx.moveTo(blueprintTracer.x - 9, blueprintTracer.y); ctx.lineTo(blueprintTracer.x + 9, blueprintTracer.y);
    ctx.moveTo(blueprintTracer.x, blueprintTracer.y - 9); ctx.lineTo(blueprintTracer.x, blueprintTracer.y + 9);
    ctx.stroke();
    ctx.fillStyle = "#f0d398";
    ctx.beginPath(); ctx.arc(blueprintTracer.x, blueprintTracer.y, 2, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function drawWall() {
    const wall = ctx.createLinearGradient(335, 0, 925, 0);
    wall.addColorStop(0, "#c7b99b");
    wall.addColorStop(.5, "#dfd1af");
    wall.addColorStop(1, "#b8aa8d");
    ctx.fillStyle = wall;
    ctx.fillRect(347, 282, 588, 316);
    ctx.fillStyle = "rgba(82,68,50,.12)";
    ctx.fillRect(347, 282, 588, 7);
    ctx.strokeStyle = "rgba(85,71,51,.24)";
    ctx.lineWidth = 2;
    ctx.strokeRect(363, 297, 556, 284);
    ctx.strokeStyle = "rgba(250,238,207,.55)";
    ctx.lineWidth = 1;
    ctx.strokeRect(370, 304, 542, 270);

    // Unpainted underdrawing, revealed as the artist works.
    ctx.save();
    ctx.globalAlpha = .14 + world.progress / 100 * .18;
    ctx.strokeStyle = "#765d45";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(641, 447, 118, Math.PI, 0);
    ctx.stroke();
    for (let i = -5; i <= 5; i++) {
      ctx.beginPath();
      ctx.moveTo(641 + i * 14, 447);
      ctx.lineTo(641 + i * 28, 330);
      ctx.stroke();
    }
    ctx.restore();

    if (world.progress > 0) drawMural(Math.min(1, world.progress / 88));
    drawTraceGuides(
      magnification,
      wallBounds.x - blueprintBounds.x * magnification,
      wallBounds.y - blueprintBounds.y * magnification,
      wallBounds
    );
    drawScaledStrokes();
    ctx.fillStyle = "rgba(65,55,43,.52)";
    ctx.font = "9px 'DM Mono', monospace";
    ctx.fillText("INTONACO · FRESCO", 380, 566);
  }

  function drawScaledStrokes() {
    if (!world.strokes.length) return;
    ctx.save();
    ctx.beginPath();
    ctx.rect(wallBounds.x, wallBounds.y, wallBounds.width, wallBounds.height);
    ctx.clip();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "rgba(244, 211, 146, .9)";
    ctx.fillStyle = "rgba(244, 211, 146, .9)";
    ctx.lineWidth = 3;
    for (const stroke of world.strokes) {
      if (!stroke.length) continue;
      if (stroke.length === 1) {
        ctx.beginPath();
        ctx.arc(stroke[0].x, stroke[0].y, 2, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }
      ctx.beginPath();
      ctx.moveTo(stroke[0].x, stroke[0].y);
      for (let i = 1; i < stroke.length; i++) ctx.lineTo(stroke[i].x, stroke[i].y);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawMural(amount) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(374, 308, 534, 261);
    ctx.clip();
    ctx.globalAlpha = Math.min(.95, amount * 1.18);
    const domeGradient = ctx.createLinearGradient(0, 333, 0, 508);
    domeGradient.addColorStop(0, "#425c70");
    domeGradient.addColorStop(1, "#728b86");
    ctx.fillStyle = domeGradient;
    ctx.beginPath();
    ctx.ellipse(641, 481, 189, 154, 0, Math.PI, 0);
    ctx.fill();
    ctx.strokeStyle = "#d4b77e";
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(641, 481, 159, Math.PI, 0); ctx.stroke();
    for (let i = -5; i <= 5; i++) {
      ctx.strokeStyle = i % 2 ? "rgba(226,201,147,.68)" : "rgba(240,219,168,.85)";
      ctx.lineWidth = i === 0 ? 2 : 1;
      ctx.beginPath();
      ctx.moveTo(641 + i * 15, 481);
      ctx.lineTo(641 + i * 30, 329);
      ctx.stroke();
    }
    ctx.fillStyle = "#e7c982";
    ctx.beginPath(); ctx.arc(641, 414, 14, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "rgba(237,211,153,.65)";
    for (let i = 0; i < 7; i++) {
      const a = i * Math.PI * 2 / 7;
      const sx = 641 + Math.cos(a) * 55, sy = 414 + Math.sin(a) * 48;
      ctx.beginPath(); ctx.arc(sx, sy, 3 + (i % 2), 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  function drawScaffolding() {
    ctx.save();
    ctx.strokeStyle = "#684f39";
    ctx.lineWidth = 9;
    ctx.lineCap = "round";
    [300, 503, 688, 865, 990].forEach((x) => {
      ctx.beginPath(); ctx.moveTo(x, 281); ctx.lineTo(x, 628); ctx.stroke();
    });
    ctx.lineWidth = 5;
    [[281, 310], [451, 310], [592, 310], [628, 310]].forEach(([y, end]) => {
      ctx.beginPath(); ctx.moveTo(285, y); ctx.lineTo(end, y); ctx.stroke();
    });
    ctx.strokeStyle = "#98734e";
    ctx.lineWidth = 4;
    for (let x = 300; x < 984; x += 185) {
      ctx.beginPath(); ctx.moveTo(x, 451); ctx.lineTo(x + 185, 592); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x + 185, 451); ctx.lineTo(x, 592); ctx.stroke();
    }
    const plank = ctx.createLinearGradient(0, 586, 0, 611);
    plank.addColorStop(0, "#bc9361"); plank.addColorStop(1, "#795b3e");
    ctx.fillStyle = plank;
    ctx.fillRect(270, 583, 735, 18);
    ctx.fillStyle = "#d2ab75";
    ctx.fillRect(270, 583, 735, 4);
    ctx.fillStyle = "rgba(39,44,40,.35)";
    ctx.fillRect(270, 601, 735, 7);
    ctx.restore();
  }

  function drawPantograph() {
    const anchorX = player.x + player.facing * 19;
    const anchorY = player.y - (player.crouching ? 30 : 39);
    const paintX = pantographTarget.x;
    const paintY = pantographTarget.y;
    const dx = paintX - anchorX;
    const dy = paintY - anchorY;
    const length = Math.max(1, Math.hypot(dx, dy));
    const perpendicularX = -dy / length;
    const perpendicularY = dx / length;
    const jointOneX = anchorX + dx * .32 + perpendicularX * 32;
    const jointOneY = anchorY + dy * .32 + perpendicularY * 32;
    const jointTwoX = anchorX + dx * .69 - perpendicularX * 25;
    const jointTwoY = anchorY + dy * .69 - perpendicularY * 25;
    ctx.save();
    ctx.setLineDash([4, 6]);
    ctx.strokeStyle = "rgba(231, 205, 153, .38)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(blueprintTracer.x, blueprintTracer.y);
    ctx.lineTo(paintX, paintY);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = "#4d4438";
    ctx.lineWidth = 4;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(anchorX, anchorY);
    ctx.lineTo(jointOneX, jointOneY);
    ctx.lineTo(jointTwoX, jointTwoY);
    ctx.lineTo(paintX, paintY);
    ctx.lineTo(jointOneX, jointOneY);
    ctx.stroke();
    ctx.strokeStyle = "#d0aa70";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(anchorX + dx * .24, anchorY + dy * .24);
    ctx.lineTo(anchorX + dx * .61, anchorY + dy * .61);
    ctx.lineTo(jointTwoX, jointTwoY);
    ctx.stroke();
    [[anchorX, anchorY], [jointOneX, jointOneY], [jointTwoX, jointTwoY], [paintX, paintY]].forEach(([x, y]) => {
      ctx.fillStyle = "#e1c08a"; ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2); ctx.fill();
    });
    ctx.strokeStyle = "rgba(255,235,191,.74)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(paintX, paintY, 8, 0, Math.PI * 2);
    ctx.moveTo(paintX - 12, paintY); ctx.lineTo(paintX - 5, paintY);
    ctx.moveTo(paintX + 5, paintY); ctx.lineTo(paintX + 12, paintY);
    ctx.moveTo(paintX, paintY - 12); ctx.lineTo(paintX, paintY - 5);
    ctx.moveTo(paintX, paintY + 5); ctx.lineTo(paintX, paintY + 12);
    ctx.stroke();
    if (world.targetCollision && isNearWall()) {
      ctx.fillStyle = "rgba(157, 211, 157, .9)";
      ctx.beginPath(); ctx.arc(paintX, paintY, 5 + Math.sin(world.time * 12) * 2, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  function drawPlayer() {
    const x = player.x, feet = player.y;
    ctx.save();
    ctx.translate(x, feet);
    ctx.scale(player.facing, player.crouching ? .72 : 1);
    ctx.fillStyle = "rgba(32,34,32,.24)";
    ctx.beginPath(); ctx.ellipse(0, 2, 17, 4, 0, 0, Math.PI * 2); ctx.fill();

    // Boots and legs
    ctx.strokeStyle = "#413d36"; ctx.lineWidth = 7; ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(-5, -24); ctx.lineTo(-8, -5); ctx.lineTo(-13, -2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(5, -24); ctx.lineTo(9, -6); ctx.lineTo(15, -3); ctx.stroke();
    // Tunic
    ctx.fillStyle = "#a74f3c";
    ctx.beginPath(); ctx.moveTo(-12, -55); ctx.lineTo(11, -55); ctx.lineTo(15, -25); ctx.lineTo(-14, -25); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#d0a15e";
    ctx.fillRect(-12, -48, 24, 3);
    // Arm and brush
    ctx.strokeStyle = "#d49a70"; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(8, -49); ctx.lineTo(18, -38); ctx.lineTo(24, -45); ctx.stroke();
    ctx.strokeStyle = "#73553b"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(23, -44); ctx.lineTo(27, -61); ctx.stroke();
    ctx.fillStyle = "#e3d0a7";
    ctx.beginPath(); ctx.moveTo(25, -60); ctx.lineTo(30, -64); ctx.lineTo(29, -57); ctx.closePath(); ctx.fill();
    // Head, hair, cap
    ctx.fillStyle = "#d49a70";
    ctx.beginPath(); ctx.arc(0, -67, 10, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#41392f";
    ctx.beginPath(); ctx.arc(-1, -70, 10, Math.PI, 0); ctx.lineTo(8, -63); ctx.quadraticCurveTo(0, -58, -9, -65); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#bd8d54";
    ctx.beginPath(); ctx.ellipse(0, -76, 11, 4, 0, Math.PI, 0); ctx.fill();
    ctx.fillStyle = "#e0bc7f";
    ctx.fillRect(-11, -77, 22, 2);
    ctx.restore();
  }

  function drawDust() {
    ctx.save();
    for (let i = 0; i < 24; i++) {
      const x = (i * 193 + world.time * (7 + i % 5)) % W;
      const y = 300 + ((i * 79 + Math.sin(world.time + i) * 12) % 320);
      ctx.fillStyle = `rgba(255,235,184,${.12 + (i % 3) * .04})`;
      ctx.beginPath(); ctx.arc(x, y, 1 + i % 2, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  function draw() {
    ctx.clearRect(0, 0, W, H);
    drawBackground();
    drawWall();
    drawBlueprint();
    drawScaffolding();
    drawPantograph();
    drawPlayer();
    drawDust();
  }

  function isNearWall() {
    return player.x > 375 && player.x < 915 && player.grounded;
  }

  function updatePantographTarget(event) {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return false;
    const pointerX = (event.clientX - rect.left) * W / rect.width;
    const pointerY = (event.clientY - rect.top) * H / rect.height;
    const onBlueprint = pointerX >= blueprintBounds.x &&
      pointerX <= blueprintBounds.x + blueprintBounds.width &&
      pointerY >= blueprintBounds.y &&
      pointerY <= blueprintBounds.y + blueprintBounds.height;
    const onWall = pointerX >= wallBounds.x &&
      pointerX <= wallBounds.x + wallBounds.width &&
      pointerY >= wallBounds.y &&
      pointerY <= wallBounds.y + wallBounds.height;

    if (onBlueprint) {
      world.started = true;
      blueprintDestination.x = pointerX;
      blueprintDestination.y = pointerY;
      pantographDestination.x = wallBounds.x + (pointerX - blueprintBounds.x) * magnification;
      pantographDestination.y = wallBounds.y + (pointerY - blueprintBounds.y) * magnification;
      return true;
    }
    if (onWall) {
      world.started = true;
      pantographDestination.x = pointerX;
      pantographDestination.y = pointerY;
      blueprintDestination.x = blueprintBounds.x + (pointerX - wallBounds.x) / magnification;
      blueprintDestination.y = blueprintBounds.y + (pointerY - wallBounds.y) / magnification;
      return true;
    }
    return false;
  }

  function recordPaintPoint() {
    if (!world.currentStroke) {
      world.currentStroke = [];
      world.strokes.push(world.currentStroke);
    }
    const point = { x: pantographTarget.x, y: pantographTarget.y };
    const previous = world.currentStroke[world.currentStroke.length - 1];
    if (!previous || Math.hypot(point.x - previous.x, point.y - previous.y) >= 1.5) {
      world.currentStroke.push(point);
    }
    while (world.strokes.length > 80) world.strokes.shift();
  }

  function update(dt) {
    if (world.completed) return;
    world.time += dt;
    const direction = Number(keys.has("d") || keys.has("arrowright")) -
      Number(keys.has("a") || keys.has("arrowleft"));
    const maxSpeed = keys.has("shift") ? 285 : 220;
    const acceleration = player.grounded ? 1500 : 850;
    const friction = player.grounded ? 1800 : 280;
    const targetSpeed = direction * maxSpeed;
    const response = direction ? acceleration : friction;
    const speedDifference = targetSpeed - player.vx;
    player.vx += Math.sign(speedDifference) * Math.min(Math.abs(speedDifference), response * dt);
    if (!direction && Math.abs(player.vx) < 1) player.vx = 0;
    if (direction) player.facing = direction;
    if (direction || jumpPressed || keys.has("e") || pointerDown) world.started = true;
    if (world.started) world.elapsed += dt;
    timerValue.textContent = formatTime(world.elapsed);
    player.crouching = player.grounded && (keys.has("s") || keys.has("arrowdown"));
    const follow = 1 - Math.exp(-18 * dt);
    blueprintTracer.x += (blueprintDestination.x - blueprintTracer.x) * follow;
    blueprintTracer.y += (blueprintDestination.y - blueprintTracer.y) * follow;
    pantographTarget.x += (pantographDestination.x - pantographTarget.x) * follow;
    pantographTarget.y += (pantographDestination.y - pantographTarget.y) * follow;
    player.x += player.vx * dt;
    if (player.x < 280 || player.x > 980) {
      player.x = Math.max(280, Math.min(980, player.x));
      player.vx = 0;
    }

    if (jumpPressed && player.grounded) {
      player.vy = -390;
      player.grounded = false;
    }
    jumpPressed = false;
    if (!player.grounded) {
      player.vy += 940 * dt;
      player.y += player.vy * dt;
      if (player.y >= floorY) {
        player.y = floorY;
        player.vy = 0;
        player.grounded = true;
      }
    }

    const isPainting = isNearWall() &&
      (keys.has("e") || (pointerDown && pointerIsOverWorkArea));
    world.targetCollision = false;
    if (isPainting) {
      world.targetCollision = traceSegment(lastTracePosition, blueprintTracer);
      if (world.targetCollision) recordPaintPoint();
      else world.currentStroke = null;
    } else {
      world.currentStroke = null;
    }
    lastTracePosition.x = blueprintTracer.x;
    lastTracePosition.y = blueprintTracer.y;
    world.progress = tracedLength >= totalTraceLength - .001
      ? 100
      : Math.min(99.99, tracedLength / totalTraceLength * 100);
    world.score = Math.round(world.progress * 10);
    if (world.progress >= 100 && !world.painted) {
      finishLevel();
      objectiveHint.textContent = "Every guide traced. A masterpiece!";
    }
    const percentage = Math.floor(world.progress);
    progressValue.textContent = `${percentage}%`;
    progressFill.style.width = `${percentage}%`;
    if (!world.completed) scoreValue.textContent = String(world.score).padStart(4, "0");
    if (world.progress < 100) {
      if (!isNearWall()) {
        objectiveHint.textContent = "Move closer to the fresco wall to trace.";
      } else if (isPainting && world.targetCollision) {
        objectiveHint.textContent = "On target! Keep following the gold outlines.";
      } else if (world.progress > 0) {
        objectiveHint.textContent = `${percentage}% traced. Return to a gold outline to continue.`;
      } else {
        objectiveHint.textContent = "Follow the gold outlines; hold E or click and drag.";
      }
    }
  }

  function frame(timestamp) {
    const dt = Math.min((timestamp - lastTime) / 1000 || 0, 0.04);
    lastTime = timestamp;
    update(dt);
    draw();
    requestAnimationFrame(frame);
  }

  function reset() {
    world.progress = 0;
    world.elapsed = 0;
    world.score = 0;
    world.finalScore = 0;
    world.started = false;
    world.completed = false;
    world.painted = false;
    world.strokes = [];
    world.currentStroke = null;
    world.targetCollision = false;
    tracedLength = 0;
    for (const cell of traceCells) cell.covered = false;
    player.x = 340;
    player.vx = 0;
    player.y = floorY;
    player.vy = 0;
    player.grounded = true;
    player.crouching = false;
    blueprintTracer.x = blueprintBounds.x + blueprintBounds.width / 2;
    blueprintTracer.y = blueprintBounds.y + blueprintBounds.height / 2;
    blueprintDestination.x = blueprintTracer.x;
    blueprintDestination.y = blueprintTracer.y;
    lastTracePosition.x = blueprintTracer.x;
    lastTracePosition.y = blueprintTracer.y;
    pantographTarget.x = wallBounds.x + wallBounds.width / 2;
    pantographTarget.y = wallBounds.y + wallBounds.height / 2;
    pantographDestination.x = pantographTarget.x;
    pantographDestination.y = pantographTarget.y;
    pointerDown = false;
    pointerIsOverWorkArea = false;
    jumpPressed = false;
    keys.clear();
    progressValue.textContent = "0%";
    progressFill.style.width = "0%";
    timerValue.textContent = "00:00";
    scoreValue.textContent = "0000";
    levelUnlockStatus.textContent = world.level2Unlocked ? "UNLOCKED" : "LOCKED";
    objectiveHint.textContent = "Follow the gold outlines; hold E or click and drag.";
    completionToast.classList.remove("visible");
    hideLevelOverlay();
  }

  window.addEventListener("resize", resize);
  window.addEventListener("keydown", (event) => {
    const key = event.key.toLowerCase();
    if (["arrowleft", "arrowright", "arrowup", "arrowdown", " "].includes(key)) event.preventDefault();
    if (!event.repeat && ["arrowup", "w", " "].includes(key)) jumpPressed = true;
    keys.add(key);
  });
  window.addEventListener("keyup", (event) => keys.delete(event.key.toLowerCase()));
  window.addEventListener("blur", () => {
    keys.clear();
    pointerDown = false;
    pointerIsOverWorkArea = false;
    world.currentStroke = null;
    jumpPressed = false;
  });
  resetButton.addEventListener("click", reset);
  document.getElementById("replay-level-button").addEventListener("click", reset);
  document.getElementById("replay-level-two-button").addEventListener("click", reset);
  document.getElementById("next-level-button").addEventListener("click", () => {
    if (!world.level2Unlocked) return;
    completionCard.hidden = true;
    levelTwoCard.hidden = false;
  });
  document.getElementById("return-results-button").addEventListener("click", () => {
    levelTwoCard.hidden = true;
    completionCard.hidden = false;
  });
  canvas.addEventListener("pointermove", (event) => {
    pointerIsOverWorkArea = updatePantographTarget(event);
  });
  canvas.addEventListener("pointerdown", (event) => {
    canvas.focus();
    pointerIsOverWorkArea = updatePantographTarget(event);
    pointerDown = event.button === 0 && pointerIsOverWorkArea;
  });
  window.addEventListener("pointerup", () => {
    pointerDown = false;
    world.currentStroke = null;
  });
  canvas.addEventListener("pointerleave", () => {
    pointerIsOverWorkArea = false;
    pointerDown = false;
    world.currentStroke = null;
  });
  canvas.addEventListener("contextmenu", (event) => event.preventDefault());
  canvas.tabIndex = 0;
  player.y = floorY;
  resize();
  requestAnimationFrame(frame);
})();
