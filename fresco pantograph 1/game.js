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
  const commissionNumber = document.getElementById("commission-number");
  const objectiveTitle = document.getElementById("objective-title");
  const locationName = document.getElementById("location-name");
  const levelStatLabel = document.getElementById("level-stat-label");
  const tideIndicator = document.getElementById("tide-indicator");
  const tideState = document.getElementById("tide-state");
  const tideDescription = document.getElementById("tide-description");
  const tideFill = document.getElementById("tide-fill");
  const challengeHint = document.getElementById("challenge-hint");
  const completionEyebrow = document.getElementById("completion-eyebrow");
  const completionTitle = document.getElementById("completion-title");
  const completionMessage = document.getElementById("completion-message");
  const replayLevelButton = document.getElementById("replay-level-button");
  const nextLevelButton = document.getElementById("next-level-button");

  const W = 1280;
  const H = 720;
  const keys = new Set();
  const player = { x: 340, y: 0, vx: 0, vy: 0, facing: 1, grounded: true, crouching: false };
  const world = {
    level: 1,
    progress: 0,
    time: 0,
    elapsed: 0,
    score: 0,
    finalScore: 0,
    started: false,
    completed: false,
    level2Unlocked: false,
    painted: false,
    tideLevel: 0,
    tidePhase: "flood",
    obstacleCollision: false,
    strokes: [],
    currentStroke: null,
    targetCollision: false
  };
  const floorY = 598;
  const levelOneBlueprintBounds = { x: 75, y: 444, width: 164, height: 80 };
  const levelOneWallBounds = { x: 374, y: 308, width: 164 * 3.26, height: 80 * 3.26 };
  const levelOneMagnification = 3.26;
  const levelOneTarget = createTraceTarget(
    levelOneBlueprintBounds, levelOneWallBounds, levelOneMagnification, "dome"
  );
  const levelTwoTargets = createLevelTwoTargets();
  const levelTwoPlatforms = [
    { x: 280, y: 560, width: 720 },
    { x: 335, y: 488, width: 635 },
    { x: 390, y: 416, width: 535 },
    { x: 445, y: 344, width: 425 }
  ];
  let activeTargets = [levelOneTarget];
  let activeTarget = levelOneTarget;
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
    if (world.level === 1) world.level2Unlocked = true;
    const timeBonus = Math.max(0, 300 - Math.floor(world.elapsed)) * 5;
    world.finalScore = world.score + timeBonus;
    levelUnlockStatus.textContent = world.level === 2
      ? "COMPLETE"
      : world.level2Unlocked ? "UNLOCKED" : "LOCKED";
    completedTime.textContent = formatTime(world.elapsed);
    completedScore.textContent = String(world.finalScore).padStart(4, "0");
    scoreValue.textContent = String(world.finalScore).padStart(4, "0");
    completionEyebrow.textContent = `LEVEL ${world.level} · COMMISSION COMPLETE`;
    completionTitle.textContent = world.level === 1 ? "A fresco for the ages." : "Two frescoes, one masterpiece.";
    completionMessage.textContent = world.level === 1
      ? "Every guide traced. Your pantograph has brought the dome to life."
      : "Both designs traced. The rose window and arch now shine together.";
    replayLevelButton.textContent = `RESTART LEVEL ${world.level}`;
    nextLevelButton.textContent = world.level === 1 ? "NEXT LEVEL →" : "RETURN TO LEVEL 1";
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

  function addTracePath(target, points) {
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
      target.cells.push(cell);
      target.totalLength += length;
    }
    return { points, cells };
  }

  function createTraceTarget(sourceBounds, destinationBounds, scale, design) {
    const target = {
      sourceBounds,
      destinationBounds,
      scale,
      tracer: { x: sourceBounds.x + sourceBounds.width / 2, y: sourceBounds.y + sourceBounds.height / 2 },
      sourceDestination: { x: sourceBounds.x + sourceBounds.width / 2, y: sourceBounds.y + sourceBounds.height / 2 },
      wallTarget: { x: destinationBounds.x + destinationBounds.width / 2, y: destinationBounds.y + destinationBounds.height / 2 },
      wallDestination: { x: destinationBounds.x + destinationBounds.width / 2, y: destinationBounds.y + destinationBounds.height / 2 },
      lastPosition: { x: sourceBounds.x + sourceBounds.width / 2, y: sourceBounds.y + sourceBounds.height / 2 },
      paths: [],
      cells: [],
      totalLength: 0,
      tracedLength: 0,
      targetCollision: false
    };
    target.paths = createTracePaths(target, design);
    return target;
  }

  function createLevelTwoTargets() {
    const scale = 3;
    const targets = [
      createTraceTarget(
        { x: 75, y: 444, width: 78, height: 80 },
        { x: 374, y: 320, width: 234, height: 240 },
        scale,
        "rose"
      ),
      createTraceTarget(
        { x: 161, y: 444, width: 78, height: 80 },
        { x: 674, y: 320, width: 234, height: 240 },
        scale,
        "gothic"
      )
    ];
    for (const [targetIndex, target] of targets.entries()) {
      const source = target.sourceBounds;
      const laneWidth = source.width / 2;
      target.lanes = [
        { x: source.x, width: laneWidth },
        { x: source.x + laneWidth, width: laneWidth }
      ];
      target.obstacles = target.lanes.map((lane, laneIndex) => ({
        lane: laneIndex,
        x: lane.x + lane.width / 2,
        y: source.y + source.height / 2,
        radius: 4,
        speed: .85 + targetIndex * .12 + laneIndex * .17,
        phase: targetIndex * 1.8 + laneIndex * 2.4
      }));
    }
    return targets;
  }

  function sampleQuadratic(start, control, end, spacing) {
    const estimate = Math.hypot(control.x - start.x, control.y - start.y) +
      Math.hypot(end.x - control.x, end.y - control.y);
    const steps = Math.max(2, Math.ceil(estimate / spacing));
    return Array.from({ length: steps + 1 }, (_, index) => {
      const progress = index / steps;
      const inverse = 1 - progress;
      return {
        x: inverse * inverse * start.x + 2 * inverse * progress * control.x + progress * progress * end.x,
        y: inverse * inverse * start.y + 2 * inverse * progress * control.y + progress * progress * end.y
      };
    });
  }

  function createTracePaths(target, design) {
    const source = target.sourceBounds;
    const center = { x: source.x + source.width / 2, y: source.y + source.height / 2 };
    const add = (points) => addTracePath(target, points);
    if (design === "rose") {
      const radius = Math.min(source.width, source.height) * .36;
      const paths = [add(sampleArc(center, radius, 0, Math.PI * 2, 2.5))];
      for (let index = 0; index < 8; index++) {
        const angle = Math.PI * 2 * index / 8;
        paths.push(add(sampleLine(center, {
          x: center.x + Math.cos(angle) * radius,
          y: center.y + Math.sin(angle) * radius
        }, 2.5)));
      }
      paths.push(add(sampleArc(center, radius * .34, 0, Math.PI * 2, 2)));
      for (let lane = 0; lane < 2; lane++) {
        const laneCenterX = source.x + source.width * (lane + .5) / 2;
        const upper = { x: laneCenterX - 4, y: source.y + source.height * .24 };
        const middle = { x: laneCenterX + 4, y: center.y };
        const lower = { x: laneCenterX - 4, y: source.y + source.height * .76 };
        paths.push(add([
          ...sampleLine(upper, middle, 2.5),
          ...sampleLine(middle, lower, 2.5).slice(1)
        ]));
      }
      return paths;
    }
    if (design === "gothic") {
      const left = source.x + 8;
      const right = source.x + source.width - 8;
      const base = source.y + source.height - 4;
      const spring = source.y + 31;
      const apex = source.y + 7;
      const peak = { x: center.x, y: apex };
      const arch = [
        ...sampleLine({ x: left, y: base }, { x: left, y: spring }, 2.5),
        ...sampleQuadratic({ x: left, y: spring }, { x: left, y: apex }, peak, 2.5).slice(1),
        ...sampleQuadratic(peak, { x: right, y: apex }, { x: right, y: spring }, 2.5).slice(1),
        ...sampleLine({ x: right, y: spring }, { x: right, y: base }, 2.5).slice(1),
        ...sampleLine({ x: right, y: base }, { x: left, y: base }, 2.5).slice(1)
      ];
      const innerTop = { x: center.x, y: source.y + 25 };
      const innerLeft = { x: center.x - 15, y: source.y + 52 };
      const innerRight = { x: center.x + 15, y: source.y + 52 };
      const innerBottom = { x: center.x, y: base - 7 };
      return [
        add(arch),
        add(sampleLine(innerTop, innerRight, 2.5)),
        add(sampleLine(innerRight, innerBottom, 2.5)),
        add(sampleLine(innerBottom, innerLeft, 2.5)),
        add(sampleLine(innerLeft, innerTop, 2.5)),
        add(sampleLine({ x: center.x, y: spring }, { x: center.x, y: base - 7 }, 2.5)),
        ...[0, 1].map((lane) => {
          const laneCenterX = source.x + source.width * (lane + .5) / 2;
          const upper = { x: laneCenterX - 3, y: source.y + source.height * .57 };
          const middle = { x: laneCenterX + 3, y: source.y + source.height * .72 };
          const lower = { x: laneCenterX - 3, y: source.y + source.height * .86 };
          return add([
            ...sampleLine(upper, middle, 2.5),
            ...sampleLine(middle, lower, 2.5).slice(1)
          ]);
        })
      ];
    }

    const domeCenter = { x: center.x, y: source.y + source.height / 2 };
    const radius = 37;
    const paths = [
      add(sampleArc(domeCenter, radius, Math.PI, Math.PI * 2, 2.5)),
      add(sampleLine({ x: center.x - radius, y: domeCenter.y }, { x: center.x + radius, y: domeCenter.y }, 2.5))
    ];
    for (let index = 1; index < 6; index++) {
      const angle = Math.PI + Math.PI * index / 6;
      const endpoint = {
        x: center.x + Math.cos(angle) * radius,
        y: domeCenter.y + Math.sin(angle) * radius
      };
      paths.push(add(sampleLine(domeCenter, endpoint, 2.5)));
    }
    paths.push(add(sampleArc({ x: center.x, y: domeCenter.y - 20 }, 6, 0, Math.PI * 2, 2)));
    return paths;
  }

  function drawTraceGuides(target, scale, offsetX, offsetY, clip) {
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
    for (const path of target.paths) {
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
    for (const cell of target.cells) {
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

  function updateMovingObstacles() {
    for (const target of activeTargets) {
      if (!target.obstacles) continue;
      const source = target.sourceBounds;
      for (const obstacle of target.obstacles) {
        const lane = target.lanes[obstacle.lane];
        const motion = world.time * obstacle.speed + obstacle.phase;
        obstacle.x = lane.x + lane.width * (.5 + Math.sin(motion) * .32);
        obstacle.y = source.y + source.height * (.5 + Math.sin(motion * .73 + 1.1) * .24);
      }
    }
  }

  function segmentBlockedByObstacle(target, start, end) {
    if (!target.obstacles) return false;
    return target.obstacles.some((obstacle) =>
      distanceToSegment(obstacle, start, end) <= obstacle.radius + 2.5
    );
  }

  function traceSegment(target, start, end) {
    let collision = false;
    for (const cell of target.cells) {
      if (distanceToSegment(cell.midpoint, start, end) > 7) continue;
      collision = true;
      if (!cell.covered) {
        cell.covered = true;
        target.tracedLength += cell.length;
      }
    }
    return collision;
  }

  function drawBackground() {
    if (world.level === 2) {
      drawLevelTwoBackground();
      return;
    }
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

  function drawLevelTwoBackground() {
    const dusk = ctx.createLinearGradient(0, 0, 0, H);
    dusk.addColorStop(0, "#25364c");
    dusk.addColorStop(.48, "#53646b");
    dusk.addColorStop(1, "#9d8567");
    ctx.fillStyle = dusk;
    ctx.fillRect(0, 0, W, H);

    const glow = ctx.createRadialGradient(640, 165, 12, 640, 190, 480);
    glow.addColorStop(0, "rgba(222, 190, 132, .34)");
    glow.addColorStop(1, "rgba(222, 190, 132, 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);

    ctx.fillStyle = "#34414e";
    ctx.beginPath();
    ctx.moveTo(130, 300);
    ctx.lineTo(130, 188);
    ctx.quadraticCurveTo(640, -150, 1150, 188);
    ctx.lineTo(1150, 300);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(224, 199, 157, .28)";
    ctx.lineWidth = 5;
    for (let index = 0; index < 9; index++) {
      const x = 170 + index * 138;
      ctx.beginPath();
      ctx.moveTo(640, 24);
      ctx.quadraticCurveTo(x, 120, x, 300);
      ctx.stroke();
    }
    ctx.strokeStyle = "rgba(224, 199, 157, .2)";
    ctx.lineWidth = 2;
    [170, 260, 350, 440, 530, 620, 710, 800, 890, 980, 1070].forEach((y) => {
      if (y > 300) return;
      ctx.beginPath();
      ctx.moveTo(160, y);
      ctx.quadraticCurveTo(640, y - 100, 1120, y);
      ctx.stroke();
    });

    ctx.fillStyle = "rgba(33, 45, 54, .7)";
    for (const x of [70, 1080]) {
      ctx.beginPath();
      ctx.moveTo(x, 520);
      ctx.lineTo(x, 395);
      ctx.quadraticCurveTo(x + 65, 305, x + 130, 395);
      ctx.lineTo(x + 130, 520);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = "rgba(233, 205, 154, .16)";
    for (let index = 0; index < 8; index++) {
      const x = 130 + index * 145;
      ctx.beginPath();
      ctx.moveTo(x, 400);
      ctx.lineTo(x + 30, 330);
      ctx.lineTo(x + 60, 400);
      ctx.closePath();
      ctx.fill();
    }
    const floor = ctx.createLinearGradient(0, 515, 0, H);
    floor.addColorStop(0, "rgba(84, 69, 55, .08)");
    floor.addColorStop(1, "rgba(39, 43, 45, .55)");
    ctx.fillStyle = floor;
    ctx.fillRect(0, 515, W, H - 515);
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
    if (world.level === 1) {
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
      ctx.fillText(`TRACE HERE · ${levelOneMagnification.toFixed(2)}×`, x + 20, y + 39);
    } else {
      ctx.fillStyle = "rgba(235,220,180,.75)";
      ctx.font = "7px 'DM Mono', monospace";
      ctx.fillText("A · ROSE WINDOW", x + 13, y + 28);
      ctx.fillText("B · GOTHIC ARCH", x + 103, y + 28);
      ctx.strokeStyle = "rgba(227,208,159,.45)";
      ctx.setLineDash([2, 3]);
      ctx.beginPath(); ctx.moveTo(x + 102, y + 33); ctx.lineTo(x + 102, y + h - 12); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = "rgba(235,220,180,.55)";
      ctx.fillText("TRACE BOTH · 3×", x + 49, y + h - 9);
    }
    for (let index = 0; index < activeTargets.length; index++) {
      const target = activeTargets[index];
      drawTraceGuides(target, 1, 0, 0);
      if (world.level === 2) {
        drawSplitLaneGuides(target, 1, 0, 0, target.sourceBounds);
      }
      drawTracerMarker(target, target === activeTarget, index);
      drawMovingObstacles(target, false);
    }
    ctx.restore();
  }

  function drawTracerMarker(target, active, index) {
    const { x, y } = target.tracer;
    const hue = world.level === 2 && index === 1 ? "145, 204, 197" : "237, 205, 137";
    ctx.strokeStyle = `rgba(${hue}, ${active ? .95 : .55})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(x, y, active ? 6 : 4, 0, Math.PI * 2);
    ctx.moveTo(x - 9, y); ctx.lineTo(x + 9, y);
    ctx.moveTo(x, y - 9); ctx.lineTo(x, y + 9);
    ctx.stroke();
    ctx.fillStyle = active
      ? world.level === 2 && index === 1 ? "#a5d9d2" : "#f0d398"
      : `rgba(${hue}, .65)`;
    ctx.beginPath(); ctx.arc(x, y, 2, 0, Math.PI * 2); ctx.fill();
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
    if (world.level === 1) {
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
    } else {
      drawLevelTwoMurals(Math.min(1, world.progress / 75));
    }
    for (const target of activeTargets) {
      const offsetX = target.destinationBounds.x - target.sourceBounds.x * target.scale;
      const offsetY = target.destinationBounds.y - target.sourceBounds.y * target.scale;
      drawTraceGuides(target, target.scale, offsetX, offsetY, target.destinationBounds);
      if (world.level === 2) {
        drawSplitLaneGuides(target, target.scale, offsetX, offsetY, target.destinationBounds);
      }
    }
    drawScaledStrokes();
    for (const target of activeTargets) drawMovingObstacles(target, true);
    ctx.fillStyle = "rgba(65,55,43,.52)";
    ctx.font = "9px 'DM Mono', monospace";
    ctx.fillText("INTONACO · FRESCO", 380, 566);
  }

  function drawSplitLaneGuides(target, scale, offsetX, offsetY, clip) {
    const source = target.sourceBounds;
    const top = offsetY + source.y * scale;
    const bottom = offsetY + (source.y + source.height) * scale;
    const splitX = offsetX + (source.x + source.width / 2) * scale;
    ctx.save();
    ctx.beginPath();
    ctx.rect(clip.x, clip.y, clip.width, clip.height);
    ctx.clip();
    ctx.fillStyle = "rgba(84, 151, 151, .045)";
    ctx.fillRect(offsetX + source.x * scale, top, source.width * scale / 2, source.height * scale);
    ctx.fillStyle = "rgba(203, 165, 111, .045)";
    ctx.fillRect(splitX, top, source.width * scale / 2, source.height * scale);
    ctx.strokeStyle = "rgba(80, 126, 128, .62)";
    ctx.lineWidth = Math.max(1, scale);
    ctx.setLineDash([2 * scale, 3 * scale]);
    ctx.beginPath();
    ctx.moveTo(splitX, top);
    ctx.lineTo(splitX, bottom);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = "rgba(56, 83, 87, .8)";
    ctx.font = `${Math.max(5, 5 * scale)}px 'DM Mono', monospace`;
    const laneNames = scale === 1 ? ["L1", "L2"] : ["LANE 1", "LANE 2"];
    for (let lane = 0; lane < 2; lane++) {
      const laneCenterX = offsetX + (source.x + source.width * (lane + .5) / 2) * scale;
      ctx.fillText(laneNames[lane], laneCenterX - (scale === 1 ? 5 : 17 * scale), top + 8 * scale);
    }
    ctx.restore();
  }

  function drawMovingObstacles(target, onWall) {
    if (!target.obstacles) return;
    const scale = onWall ? target.scale : 1;
    const source = target.sourceBounds;
    const bounds = onWall ? target.destinationBounds : source;
    const offsetX = onWall ? bounds.x - source.x * scale : 0;
    const offsetY = onWall ? bounds.y - source.y * scale : 0;
    ctx.save();
    ctx.beginPath();
    ctx.rect(bounds.x, bounds.y, bounds.width, bounds.height);
    ctx.clip();
    for (const obstacle of target.obstacles) {
      const x = offsetX + obstacle.x * scale;
      const y = offsetY + obstacle.y * scale;
      const radius = obstacle.radius * scale;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(world.time * obstacle.speed);
      ctx.fillStyle = "rgba(151, 73, 58, .92)";
      ctx.strokeStyle = "rgba(244, 179, 126, .95)";
      ctx.lineWidth = Math.max(1, scale);
      ctx.beginPath();
      ctx.arc(0, 0, radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-radius * .55, 0);
      ctx.lineTo(radius * .55, 0);
      ctx.moveTo(0, -radius * .55);
      ctx.lineTo(0, radius * .55);
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }

  function drawScaledStrokes() {
    if (!world.strokes.length) return;
    ctx.save();
    ctx.beginPath();
    for (const target of activeTargets) {
      ctx.rect(
        target.destinationBounds.x,
        target.destinationBounds.y,
        target.destinationBounds.width,
        target.destinationBounds.height
      );
    }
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

  function drawLevelTwoMurals(amount) {
    ctx.save();
    ctx.globalAlpha = .2 + amount * .55;
    for (const target of activeTargets) {
      const { x, y, width, height } = target.destinationBounds;
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, width, height);
      ctx.clip();
      if (target === levelTwoTargets[0]) {
        const centerX = x + width / 2;
        const centerY = y + height / 2;
        const radius = Math.min(width, height) * .36;
        const glass = ctx.createRadialGradient(centerX, centerY, 8, centerX, centerY, radius);
        glass.addColorStop(0, "#b18d5c");
        glass.addColorStop(.35, "#527d82");
        glass.addColorStop(1, "#314b63");
        ctx.fillStyle = glass;
        ctx.beginPath(); ctx.arc(centerX, centerY, radius, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = "rgba(228, 198, 139, .82)";
        ctx.lineWidth = 2;
        for (let spoke = 0; spoke < 8; spoke++) {
          const angle = Math.PI * 2 * spoke / 8;
          ctx.beginPath();
          ctx.moveTo(centerX, centerY);
          ctx.lineTo(centerX + Math.cos(angle) * radius, centerY + Math.sin(angle) * radius);
          ctx.stroke();
        }
        ctx.beginPath(); ctx.arc(centerX, centerY, radius * .34, 0, Math.PI * 2); ctx.stroke();
      } else {
        const left = x + width * .12;
        const right = x + width * .88;
        const base = y + height * .92;
        const spring = y + height * .47;
        const apex = y + height * .08;
        const stonework = ctx.createLinearGradient(x, apex, x + width, base);
        stonework.addColorStop(0, "#405f71");
        stonework.addColorStop(1, "#846c65");
        ctx.fillStyle = stonework;
        ctx.beginPath();
        ctx.moveTo(left, base);
        ctx.lineTo(left, spring);
        ctx.quadraticCurveTo(left, apex, x + width / 2, apex);
        ctx.quadraticCurveTo(right, apex, right, spring);
        ctx.lineTo(right, base);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = "rgba(228, 198, 139, .82)";
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(x + width / 2, spring);
        ctx.lineTo(x + width / 2, base);
        ctx.moveTo(left, base - height * .12);
        ctx.lineTo(right, base - height * .12);
        ctx.stroke();
      }
      ctx.restore();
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
    if (world.level === 2) {
      drawLevelTwoScaffolding();
      return;
    }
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

  function drawLevelTwoScaffolding() {
    ctx.save();
    ctx.strokeStyle = "#594b42";
    ctx.lineWidth = 8;
    ctx.lineCap = "round";
    const uprights = [286, 355, 485, 615, 745, 875, 1005];
    for (const x of uprights) {
      ctx.beginPath(); ctx.moveTo(x, 266); ctx.lineTo(x, 635); ctx.stroke();
    }
    ctx.strokeStyle = "#83684d";
    ctx.lineWidth = 4;
    for (let index = 0; index < uprights.length - 1; index++) {
      const left = uprights[index], right = uprights[index + 1];
      ctx.beginPath(); ctx.moveTo(left, 345); ctx.lineTo(right, 488); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(right, 345); ctx.lineTo(left, 488); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(left, 488); ctx.lineTo(right, 560); ctx.stroke();
    }
    ctx.strokeStyle = "rgba(224, 193, 145, .82)";
    ctx.lineWidth = 3;
    for (const y of [334, 406, 478, 550]) {
      ctx.beginPath(); ctx.moveTo(280, y); ctx.lineTo(1005, y); ctx.stroke();
    }

    for (const platform of levelTwoPlatforms) {
      const plank = ctx.createLinearGradient(0, platform.y, 0, platform.y + 19);
      plank.addColorStop(0, "#d0a873");
      plank.addColorStop(.35, "#aa835b");
      plank.addColorStop(1, "#604a3a");
      ctx.fillStyle = plank;
      ctx.fillRect(platform.x, platform.y, platform.width, 16);
      ctx.fillStyle = "rgba(244, 217, 171, .72)";
      ctx.fillRect(platform.x, platform.y, platform.width, 3);
      ctx.fillStyle = "rgba(29, 34, 36, .34)";
      ctx.fillRect(platform.x, platform.y + 16, platform.width, 5);
      ctx.strokeStyle = "rgba(74, 59, 47, .8)";
      ctx.lineWidth = 2;
      for (let x = platform.x + 24; x < platform.x + platform.width; x += 48) {
        ctx.beginPath(); ctx.moveTo(x, platform.y + 5); ctx.lineTo(x + 22, platform.y + 15); ctx.stroke();
      }
    }
    ctx.restore();
  }

  function drawPantograph() {
    for (let index = 0; index < activeTargets.length; index++) {
      const target = activeTargets[index];
      drawPantographLinkage(target, index, target === activeTarget);
    }
  }

  function drawPantographLinkage(target, index, active) {
    const pairedOffset = world.level === 2 ? (index === 0 ? -7 : 7) : 0;
    const anchorX = player.x + player.facing * (19 + pairedOffset);
    const anchorY = player.y - (player.crouching ? 30 : 39);
    const paintX = target.wallTarget.x;
    const paintY = target.wallTarget.y;
    const dx = paintX - anchorX;
    const dy = paintY - anchorY;
    const length = Math.max(1, Math.hypot(dx, dy));
    const perpendicularX = -dy / length;
    const perpendicularY = dx / length;
    const side = index === 1 ? -1 : 1;
    const jointOneX = anchorX + dx * .32 + perpendicularX * 32 * side;
    const jointOneY = anchorY + dy * .32 + perpendicularY * 32 * side;
    const jointTwoX = anchorX + dx * .69 - perpendicularX * 25 * side;
    const jointTwoY = anchorY + dy * .69 - perpendicularY * 25 * side;
    const beam = world.level === 2 && index === 1 ? "#355d63" : "#4d4438";
    const accent = world.level === 2 && index === 1 ? "#83b8af" : "#d0aa70";
    ctx.save();
    ctx.globalAlpha = active ? 1 : .68;
    ctx.setLineDash([4, 6]);
    ctx.strokeStyle = world.level === 2 && index === 1
      ? "rgba(145, 204, 197, .42)"
      : "rgba(231, 205, 153, .38)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(target.tracer.x, target.tracer.y);
    ctx.lineTo(paintX, paintY);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = beam;
    ctx.lineWidth = 4;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(anchorX, anchorY);
    ctx.lineTo(jointOneX, jointOneY);
    ctx.lineTo(jointTwoX, jointTwoY);
    ctx.lineTo(paintX, paintY);
    ctx.lineTo(jointOneX, jointOneY);
    ctx.stroke();
    ctx.strokeStyle = accent;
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
    if (target.targetCollision && isNearWall()) {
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
    drawTide();
    drawWall();
    drawBlueprint();
    drawScaffolding();
    drawPantograph();
    drawPlayer();
    drawDust();
  }

  function drawTide() {
    const surfaceY = 656 - world.tideLevel * 64;
    const waveAmplitude = 4 + world.tideLevel * 3;
    const flowDirection = world.tidePhase === "flood" ? 1 : -1;
    const gradient = ctx.createLinearGradient(0, surfaceY, 0, H);
    gradient.addColorStop(0, "rgba(91, 156, 160, .34)");
    gradient.addColorStop(.24, "rgba(61, 116, 128, .31)");
    gradient.addColorStop(1, "rgba(27, 55, 68, .42)");

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let x = 0; x <= W; x += 24) {
      const wave = Math.sin(x * .012 + world.time * flowDirection * .7) * waveAmplitude +
        Math.sin(x * .025 - world.time * flowDirection * .42) * 2;
      ctx.lineTo(x, surfaceY + wave);
    }
    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fillStyle = gradient;
    ctx.fill();

    ctx.beginPath();
    for (let x = 0; x <= W; x += 24) {
      const wave = Math.sin(x * .012 + world.time * flowDirection * .7) * waveAmplitude +
        Math.sin(x * .025 - world.time * flowDirection * .42) * 2;
      if (x === 0) ctx.moveTo(x, surfaceY + wave);
      else ctx.lineTo(x, surfaceY + wave);
    }
    ctx.strokeStyle = world.tidePhase === "flood"
      ? "rgba(164, 213, 203, .45)"
      : "rgba(143, 184, 183, .35)";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.strokeStyle = "rgba(182, 218, 204, .14)";
    ctx.lineWidth = 1;
    for (let index = 0; index < 5; index++) {
      const x = (index * 277 + world.time * 21 * flowDirection + W) % W;
      const y = surfaceY + 13 + index * 10;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 24 + index * 4, y);
      ctx.stroke();
    }
    ctx.restore();
  }

  function updateTide() {
    const cyclePosition = (world.time % 40) / 40;
    world.tideLevel = .5 - Math.cos(cyclePosition * Math.PI * 2) * .5;
    const phase = cyclePosition < .5 ? "flood" : "ebb";
    if (world.tidePhase !== phase) {
      world.tidePhase = phase;
      const rising = phase === "flood";
      tideState.textContent = rising ? "FLOOD" : "EBB";
      tideDescription.textContent = rising ? "RISING · CURRENT BUILDS" : "RECEDING · CURRENT EASES";
      tideIndicator.dataset.phase = phase;
      tideIndicator.setAttribute("aria-label", `Tide phase: ${rising ? "flood" : "ebb"}`);
    }
    tideFill.style.transform = `scaleX(${world.tideLevel})`;
  }

  function isNearWall() {
    return player.x > 375 && player.x < 915 && player.grounded;
  }

  function updatePantographTarget(event) {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return false;
    const pointerX = (event.clientX - rect.left) * W / rect.width;
    const pointerY = (event.clientY - rect.top) * H / rect.height;
    for (const target of activeTargets) {
      const source = target.sourceBounds;
      const destination = target.destinationBounds;
      const onBlueprint = pointerX >= source.x &&
        pointerX <= source.x + source.width &&
        pointerY >= source.y &&
        pointerY <= source.y + source.height;
      const onWall = pointerX >= destination.x &&
        pointerX <= destination.x + destination.width &&
        pointerY >= destination.y &&
        pointerY <= destination.y + destination.height;

      if (onBlueprint) {
        if (activeTarget !== target) world.currentStroke = null;
        activeTarget = target;
        world.started = true;
        target.sourceDestination.x = pointerX;
        target.sourceDestination.y = pointerY;
        target.wallDestination.x = destination.x + (pointerX - source.x) * target.scale;
        target.wallDestination.y = destination.y + (pointerY - source.y) * target.scale;
        return true;
      }
      if (onWall) {
        if (activeTarget !== target) world.currentStroke = null;
        activeTarget = target;
        world.started = true;
        target.wallDestination.x = pointerX;
        target.wallDestination.y = pointerY;
        target.sourceDestination.x = source.x + (pointerX - destination.x) / target.scale;
        target.sourceDestination.y = source.y + (pointerY - destination.y) / target.scale;
        return true;
      }
    }
    return false;
  }

  function recordPaintPoint() {
    if (!world.currentStroke) {
      world.currentStroke = [];
      world.strokes.push(world.currentStroke);
    }
    const point = { x: activeTarget.wallTarget.x, y: activeTarget.wallTarget.y };
    const previous = world.currentStroke[world.currentStroke.length - 1];
    if (!previous || Math.hypot(point.x - previous.x, point.y - previous.y) >= 1.5) {
      world.currentStroke.push(point);
    }
    while (world.strokes.length > 80) world.strokes.shift();
  }

  function update(dt) {
    if (world.completed) return;
    world.time += dt;
    updateTide();
    updateMovingObstacles();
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
    const pantographResponse = 12 + world.tideLevel * 10;
    const follow = 1 - Math.exp(-pantographResponse * dt);
    for (const target of activeTargets) {
      target.tracer.x += (target.sourceDestination.x - target.tracer.x) * follow;
      target.tracer.y += (target.sourceDestination.y - target.tracer.y) * follow;
      target.wallTarget.x += (target.wallDestination.x - target.wallTarget.x) * follow;
      target.wallTarget.y += (target.wallDestination.y - target.wallTarget.y) * follow;
    }
    player.x += player.vx * dt;
    if (player.x < 280 || player.x > 980) {
      player.x = Math.max(280, Math.min(980, player.x));
      player.vx = 0;
    }

    if (world.level === 2 && player.grounded && player.y < floorY) {
      const supported = levelTwoPlatforms.some((platform) =>
        player.x + 14 > platform.x &&
        player.x - 14 < platform.x + platform.width &&
        Math.abs(player.y - platform.y) < 1
      );
      if (!supported) {
        player.grounded = false;
        player.vy = 0;
      }
    }
    if (jumpPressed && player.grounded) {
      player.vy = -390;
      player.grounded = false;
    }
    jumpPressed = false;
    if (!player.grounded) {
      const previousFeet = player.y;
      player.vy += 940 * dt;
      player.y += player.vy * dt;
      const landedPlatform = world.level === 2 && player.vy >= 0
        ? levelTwoPlatforms.find((platform) =>
          previousFeet <= platform.y &&
          player.y >= platform.y &&
          player.x + 14 > platform.x &&
          player.x - 14 < platform.x + platform.width
        )
        : null;
      if (landedPlatform) {
        player.y = landedPlatform.y;
        player.vy = 0;
        player.grounded = true;
      } else if (player.y >= floorY) {
        player.y = floorY;
        player.vy = 0;
        player.grounded = true;
      }
    }

    const isPainting = isNearWall() &&
      (keys.has("e") || (pointerDown && pointerIsOverWorkArea));
    world.targetCollision = false;
    world.obstacleCollision = false;
    for (const target of activeTargets) target.targetCollision = false;
    if (isPainting) {
      world.obstacleCollision = segmentBlockedByObstacle(
        activeTarget, activeTarget.lastPosition, activeTarget.tracer
      );
      if (world.obstacleCollision) {
        world.currentStroke = null;
      } else {
        world.targetCollision = traceSegment(activeTarget, activeTarget.lastPosition, activeTarget.tracer);
        activeTarget.targetCollision = world.targetCollision;
        if (world.targetCollision) recordPaintPoint();
        else world.currentStroke = null;
      }
    } else {
      world.currentStroke = null;
    }
    for (const target of activeTargets) {
      target.lastPosition.x = target.tracer.x;
      target.lastPosition.y = target.tracer.y;
    }
    const totalLength = activeTargets.reduce((length, target) => length + target.totalLength, 0);
    const traced = activeTargets.reduce((length, target) => length + target.tracedLength, 0);
    world.progress = traced >= totalLength - .001
      ? 100
      : Math.min(99.99, traced / totalLength * 100);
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
      } else if (isPainting && world.obstacleCollision) {
        objectiveHint.textContent = "A moving obstacle blocks this lane. Wait for a clear path.";
      } else if (isPainting && world.targetCollision) {
        objectiveHint.textContent = "On target! Keep following the gold outlines.";
      } else if (world.progress > 0) {
        objectiveHint.textContent = `${percentage}% traced. Return to a gold outline to continue.`;
      } else {
        objectiveHint.textContent = world.level === 1
          ? "Follow the gold outlines; hold E or click and drag."
          : "Trace both split lanes and avoid moving hazards.";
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

  function resetLevel(level) {
    if (level === 2 && !world.level2Unlocked) return;
    world.level = level;
    activeTargets = level === 1 ? [levelOneTarget] : levelTwoTargets;
    activeTarget = activeTargets[0];
    for (const target of activeTargets) {
      target.tracedLength = 0;
      target.targetCollision = false;
      target.sourceDestination.x = target.sourceBounds.x + target.sourceBounds.width / 2;
      target.sourceDestination.y = target.sourceBounds.y + target.sourceBounds.height / 2;
      target.tracer.x = target.sourceDestination.x;
      target.tracer.y = target.sourceDestination.y;
      target.lastPosition.x = target.tracer.x;
      target.lastPosition.y = target.tracer.y;
      target.wallDestination.x = target.destinationBounds.x + target.destinationBounds.width / 2;
      target.wallDestination.y = target.destinationBounds.y + target.destinationBounds.height / 2;
      target.wallTarget.x = target.wallDestination.x;
      target.wallTarget.y = target.wallDestination.y;
      for (const cell of target.cells) cell.covered = false;
    }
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
    world.obstacleCollision = false;
    player.x = level === 1 ? 340 : 320;
    player.vx = 0;
    player.y = level === 1 ? floorY : levelTwoPlatforms[0].y;
    player.vy = 0;
    player.grounded = true;
    player.crouching = false;
    pointerDown = false;
    pointerIsOverWorkArea = false;
    jumpPressed = false;
    keys.clear();
    progressValue.textContent = "0%";
    progressFill.style.width = "0%";
    timerValue.textContent = "00:00";
    scoreValue.textContent = "0000";
    commissionNumber.textContent = level === 1 ? "01" : "02";
    objectiveTitle.innerHTML = level === 1 ? "Bring the heavens<br>to life." : "Design the rose<br>and arch.";
    locationName.textContent = level === 1 ? "FLORENCE · 1493" : "CATHEDRAL · 1493";
    challengeHint.hidden = level !== 2;
    levelStatLabel.textContent = "LEVEL 02";
    levelUnlockStatus.textContent = level === 2 ? "ACTIVE" : world.level2Unlocked ? "UNLOCKED" : "LOCKED";
    objectiveHint.textContent = level === 1
      ? "Follow the gold outlines; hold E or click and drag."
      : "Trace both split lanes and avoid moving hazards.";
    completionToast.classList.remove("visible");
    hideLevelOverlay();
  }

  function reset() {
    resetLevel(world.level);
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
  nextLevelButton.addEventListener("click", () => {
    if (!world.level2Unlocked) return;
    if (world.level === 1) {
      completionCard.hidden = true;
      levelTwoCard.hidden = false;
    } else {
      resetLevel(1);
    }
  });
  document.getElementById("return-results-button").addEventListener("click", () => {
    levelTwoCard.hidden = true;
    completionCard.hidden = false;
  });
  document.getElementById("begin-level-two-button").addEventListener("click", () => resetLevel(2));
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
