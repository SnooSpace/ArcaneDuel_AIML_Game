// ============================================================
// PART 3: GAME ENGINE (Game class, wave system, collisions)
// game-engine.js  (depends on game-ml.js + game-entities.js)
// ============================================================

class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.state = "idle"; // idle | running | paused | over

    // Player
    this.player = { hp: 3, maxHp: 3, mana: 100, maxMana: 100 };

    // Game state
    this.score = 0;
    this.wave = 1;
    this.enemies = [];
    this.projectiles = [];
    this.spellCooldowns = {};
    this.spellStats = { fist: 0, palm: 0, point: 0, peace: 0, shaka: 0 };

    // Effects
    this.shieldActive = false;
    this.shieldEndTime = 0;
    this.vortexActive = false;
    this.vortexEndTime = 0;
    this.vortexRotation = 0;
    this.flashActive = false;
    this.flashColor = "#ff0000";
    this.flashAlpha = 0;
    this.flashDecay = 0;

    // Systems
    this.particles = new ParticleSystem();
    this.screenShake = new ScreenShake();
    this.floatingTexts = [];

    // Wave spawning
    this.spawnQueue = [];
    this.spawnTimer = 0;
    this.waveCompleteTimer = 0;
    this.waveCompleting = false;

    // Wave announcement
    this.waveAnnouncement = { text: "", alpha: 0, timer: 0, phase: "idle" };

    // Stars (for local drawing)
    this.stars = [];

    // Current spell color for wizard
    this.currentSpellColor = "#ffffff";
    this.isCasting = false;
    this.castingTimer = 0;

    this.lastTime = 0;
    this._rafId = null;
  }

  // ── Init & Start ──────────────────────────────────────────
  start() {
    if (this._rafId) cancelAnimationFrame(this._rafId);

    // Reset all state
    this.state = "running";
    this.player = { hp: 3, maxHp: 3, mana: 100, maxMana: 100 };
    this.score = 0;
    this.wave = 1;
    this.enemies = [];
    this.projectiles = [];
    this.spellCooldowns = {};
    this.spellStats = { fist: 0, palm: 0, point: 0, peace: 0, shaka: 0 };
    this.shieldActive = false;
    this.vortexActive = false;
    this.flashActive = false;
    this.particles = new ParticleSystem();
    this.floatingTexts = [];
    this.waveCompleting = false;
    this.currentSpellColor = "#ffffff";
    this.isCasting = false;
    this.castingTimer = 0;

    // Build stars
    this.stars = [];
    for (let i = 0; i < 200; i++) {
      this.stars.push({
        x: Math.random() * this.canvas.width,
        y: Math.random() * this.canvas.height,
        size: Math.random() * 2 + 0.5,
        speed: Math.random() * 50 + 10,
        opacity: Math.random(),
        phase: Math.random() * Math.PI * 2
      });
    }

    this._showWaveAnnouncement(`WAVE ${this.wave}`);
    this._buildWave();

    this.lastTime = performance.now();
    this._loop(this.lastTime);
  }

  _loop(timestamp) {
    const dt = Math.min(timestamp - this.lastTime, 50);
    this.lastTime = timestamp;
    if (this.state === "running") {
      this.update(dt);
      this.render(dt);
    }
    this._rafId = requestAnimationFrame(t => this._loop(t));
  }

  // ── Wave System ───────────────────────────────────────────
  _buildWave() {
    const count = 3 + this.wave * 2;
    this.spawnQueue = [];
    for (let i = 0; i < count; i++) {
      this.spawnQueue.push(this._pickEnemyType());
    }
    this.spawnTimer = 0;
  }

  _pickEnemyType() {
    const r = Math.random();
    if (this.wave <= 2) return "grunt";
    if (this.wave <= 4) return r < 0.7 ? "grunt" : "runner";
    if (r < 0.5) return "grunt";
    if (r < 0.75) return "runner";
    return "tank";
  }

  _spawnDelay() {
    return Math.max(400, 1200 - this.wave * 80);
  }

  _spawnNext() {
    if (this.spawnQueue.length === 0) return;
    const type = this.spawnQueue.shift();
    const y = 100 + Math.random() * (this.canvas.height - 200);
    this.enemies.push(new Enemy(this.canvas.width + 40, y, type, this.wave));
  }

  _showWaveAnnouncement(text) {
    this.waveAnnouncement = { text, alpha: 0, timer: 0, phase: "in" };
  }

  nextWave() {
    this.wave++;
    this._showWaveAnnouncement(`WAVE ${this.wave}`);
    this._buildWave();
    this.waveCompleting = false;
  }

  // ── Update ────────────────────────────────────────────────
  update(dt) {
    if (this.state !== "running") return;

    const now = Date.now();

    // Mana regen
    this.player.mana = Math.min(
      this.player.maxMana,
      this.player.mana + 8 * (dt / 1000)
    );

    // Casting timer
    if (this.isCasting) {
      this.castingTimer -= dt;
      if (this.castingTimer <= 0) this.isCasting = false;
    }

    // Shield expiry
    if (this.shieldActive && now > this.shieldEndTime) {
      this.shieldActive = false;
    }

    // Vortex logic
    if (this.vortexActive) {
      if (now > this.vortexEndTime) {
        this.vortexActive = false;
      } else {
        this.vortexRotation += 0.05;
        const cx = this.canvas.width / 2, cy = this.canvas.height / 2;
        for (const enemy of this.enemies) {
          const angle = Math.atan2(cy - enemy.y, cx - enemy.x);
          enemy.x += Math.cos(angle) * 3;
          enemy.y += Math.sin(angle) * 3;
          enemy.hp -= SPELLS.shaka.damage * (dt / 1000);
          this.particles.emitDirectional(
            enemy.x, enemy.y, 1, "#c77dff",
            angle, 2
          );
        }
      }
    }

    // Spawn queue
    if (this.spawnQueue.length > 0) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        this._spawnNext();
        this.spawnTimer = this._spawnDelay();
      }
    }

    // Update enemies
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      e.update(dt);

      // Enemy reached wizard
      if (e.x < 50) {
        if (this.shieldActive) {
          // Shield pushes the enemy back and damages it
          this.particles.emit(e.x, e.y, 20, "#4cc9f0", Math.PI * 2, 4);
          e.x = 120;
          e.hp -= 20;
          window.playSound && window.playSound("hit");
          if (e.hp <= 0) {
            this._killEnemy(i);
          }
        } else {
          this.enemies.splice(i, 1);
          this.takeDamage();
        }
      }
    }

    // Update projectiles & collisions
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const proj = this.projectiles[i];
      proj.update(dt, this.canvas.width, this.canvas.height);
      if (!proj.active) { this.projectiles.splice(i, 1); continue; }
      this._checkProjectileCollisions(proj);
    }

    // Remove dead enemies
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      if (this.enemies[i].hp <= 0) {
        this._killEnemy(i);
      }
    }

    // Particles
    this.particles.update(dt);

    // Floating texts
    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.y += ft.vy;
      ft.alpha -= 0.02;
      if (ft.alpha <= 0) this.floatingTexts.splice(i, 1);
    }

    // Screen flash decay
    if (this.flashActive) {
      this.flashAlpha -= this.flashDecay * (dt / 1000);
      if (this.flashAlpha <= 0) { this.flashActive = false; this.flashAlpha = 0; }
    }

    // Wave announcement alpha
    const ann = this.waveAnnouncement;
    if (ann.phase === "in") {
      ann.alpha = Math.min(1, ann.alpha + dt / 400);
      ann.timer += dt;
      if (ann.timer > 1500) ann.phase = "out";
    } else if (ann.phase === "out") {
      ann.alpha = Math.max(0, ann.alpha - dt / 600);
      if (ann.alpha <= 0) ann.phase = "idle";
    }

    // Wave complete check
    if (
      !this.waveCompleting &&
      this.spawnQueue.length === 0 &&
      this.enemies.length === 0
    ) {
      this.waveCompleting = true;
      this._showWaveAnnouncement("WAVE COMPLETE!");
      setTimeout(() => this.nextWave(), 2500);
    }

    // Update cooldown rings
    const cdKeys = { fist:"fireball", point:"lightning", palm:"shield", peace:"frost", shaka:"vortex" };
    for (const [key, ringKey] of Object.entries(cdKeys)) {
      const spell = SPELLS[key];
      const last = this.spellCooldowns[key] || 0;
      const elapsed = Date.now() - last;
      const fraction = Math.min(1, elapsed / spell.cooldown);
      window.setCooldownProgress(ringKey, fraction);
    }

    // HUD
    window.updateHUD({
      hp: this.player.hp,
      maxHp: this.player.maxHp,
      mana: this.player.mana,
      maxMana: this.player.maxMana,
      score: this.score.toLocaleString(),
      wave: this.wave,
      gesture: window._lastGestureLabel || "—",
      spell: SPELLS[window._lastGestureLabel]?.name || "—",
      confidence: window._lastConf ? Math.round(window._lastConf * 100) : "—"
    });
  }

  // ── Collision Detection ───────────────────────────────────
  _checkProjectileCollisions(proj) {
    for (let j = this.enemies.length - 1; j >= 0; j--) {
      const e = this.enemies[j];
      const dx = proj.x - e.x, dy = proj.y - e.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist < proj.radius + e.radius) {
        // Piercing check
        if (proj.piercing && proj.hitEnemies.has(e)) continue;
        if (proj.piercing) proj.hitEnemies.add(e);
        else proj.active = false;

        e.hp -= proj.damage;
        this.particles.emit(e.x, e.y, 15, proj.color, Math.PI * 2, 3);

        // AOE for fist
        if (SPELLS[proj.spellKey]?.aoe) {
          const aoeR = SPELLS[proj.spellKey].aoe;
          for (const other of this.enemies) {
            if (other === e) continue;
            const dx2 = other.x - e.x, dy2 = other.y - e.y;
            if (Math.sqrt(dx2 * dx2 + dy2 * dy2) < aoeR) {
              other.hp -= proj.damage * 0.5;
              this.particles.emit(other.x, other.y, 8, proj.color, Math.PI * 2, 2);
            }
          }
        }

        if (!proj.active) break;
      }
    }
  }

  _killEnemy(index) {
    const e = this.enemies[index];
    const gained = 10 * this.wave;
    this.score += gained;
    this.floatingTexts.push({
      x: e.x, y: e.y,
      text: "+" + gained,
      alpha: 1, vy: -1,
      color: e.waveColor
    });
    this.particles.emit(e.x, e.y, 25, "#888888", Math.PI * 2, 4);
    this.enemies.splice(index, 1);
  }

  // ── Spell Casting ─────────────────────────────────────────
  castSpell(gestureLabel) {
    const spell = SPELLS[gestureLabel];
    if (!spell) return;
    if (this.player.mana < spell.manaCost) {
      // Flash mana bar red
      const bar = document.getElementById("mana-bar-fill");
      if (bar) { bar.style.background = "#ff0000"; setTimeout(() => { bar.style.background = "#4cc9f0"; }, 300); }
      return;
    }
    const now = Date.now();
    if (now - (this.spellCooldowns[gestureLabel] || 0) < spell.cooldown) return;

    this.player.mana -= spell.manaCost;
    this.spellCooldowns[gestureLabel] = now;
    this.spellStats[gestureLabel]++;
    this.currentSpellColor = spell.color;
    this.isCasting = true;
    this.castingTimer = 300;
    window.playSound && window.playSound(gestureLabel);

    const startY = this.canvas.height / 2;
    let targetAngle = 0;
    
    // Auto-aim: target the enemy closest to the player (lowest X)
    let targetEnemy = null;
    let minX = Infinity;
    for (const e of this.enemies) {
      if (e.x < minX) {
        minX = e.x;
        targetEnemy = e;
      }
    }
    if (targetEnemy) {
      targetAngle = Math.atan2(targetEnemy.y - startY, targetEnemy.x - 80);
    }

    switch (gestureLabel) {
      case "fist":
        this.projectiles.push(new Projectile(80, startY, "fist", targetAngle));
        break;
      case "point":
        this.projectiles.push(new Projectile(80, startY, "point", targetAngle));
        break;
      case "palm":
        this.shieldActive = true;
        this.shieldEndTime = now + 4000;
        document.getElementById("pip-container")?.classList.add("shield-active");
        setTimeout(() => document.getElementById("pip-container")?.classList.remove("shield-active"), 4000);
        break;
      case "peace":
        this._castFrostNova();
        break;
      case "shaka":
        this.vortexActive = true;
        this.vortexEndTime = now + 1500;
        break;
    }
  }

  _castFrostNova() {
    const spell = SPELLS.peace;
    this.flashColor = "#caf0f8";
    this.flashAlpha = 0.4;
    this.flashDecay = 1.5;
    this.flashActive = true;
    this.particles.emit(
      this.canvas.width / 2, this.canvas.height / 2,
      60, "#caf0f8", Math.PI * 2, 8
    );
    for (const enemy of this.enemies) {
      const dx = enemy.x - 80, dy = enemy.y - this.canvas.height / 2;
      if (Math.sqrt(dx * dx + dy * dy) < spell.aoe || true) { // hits all
        enemy.hp -= spell.damage;
        enemy.frozen = true;
        enemy.frozenTimer = spell.freezeDuration;
        this.particles.emit(enemy.x, enemy.y, 20, "#caf0f8", Math.PI * 2, 4);
      }
    }
  }

  // ── Damage ────────────────────────────────────────────────
  takeDamage() {
    this.player.hp--;
    this.screenShake.shake(8, 400);
    this.flashColor = "#ff0000";
    this.flashAlpha = 0.35;
    this.flashDecay = 2;
    this.flashActive = true;
    window.playSound && window.playSound("hit");
    if (this.player.hp <= 0) this.gameOver();
  }

  gameOver() {
    this.state = "over";
    const spellsDisplay = {};
    for (const [key, count] of Object.entries(this.spellStats)) {
      const s = SPELLS[key];
      spellsDisplay[`${s.emoji} ${s.name}`] = count;
    }
    setTimeout(() => {
      const matrix = buildConfusionMatrix();
      const metrics = buildMetrics(matrix);
      const mode = window._knnUsed ? 'knn' : 'rule';
      window.hooks.populateGameOver({
        score: this.score,
        wave: this.wave,
        spells: spellsDisplay,
        confusionMatrix: matrix,
        metrics
      });
      // Always show metrics — works for both rule-based and KNN modes
      window.hooks.populateConfusionGrid(matrix);
      window.hooks.populateMLMetrics(metrics, mode);
      window.hooks.goToGameOver();
    }, 600);
  }

  // ── Render ────────────────────────────────────────────────
  render(dt) {
    const ctx = this.ctx;
    const { width: W, height: H } = this.canvas;
    ctx.clearRect(0, 0, W, H);

    const { dx, dy } = this.screenShake.getOffset();
    ctx.save();
    ctx.translate(dx, dy);

    // Background — dark base fill
    ctx.fillStyle = "#0a0a1a";
    ctx.fillRect(0, 0, W, H);

    // Stars
    const time = Date.now() / 1000;
    for (const s of this.stars) {
      s.x -= s.speed * (dt / 1000);
      if (s.x < 0) s.x += W;
      ctx.globalAlpha = 0.3 + 0.4 * Math.sin(time + s.phase);
      ctx.fillStyle = "white";
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Play area gradient (right side = enemy territory)
    const playGrad = ctx.createLinearGradient(0, 0, W, 0);
    playGrad.addColorStop(0, "rgba(10,10,26,0)");
    playGrad.addColorStop(0.5, "rgba(30,10,40,0.15)");
    playGrad.addColorStop(1, "rgba(60,10,10,0.25)");
    ctx.fillStyle = playGrad;
    ctx.fillRect(0, 0, W, H);

    // Wizard
    const floatOffset = Math.sin(Date.now() / 800) * 4;
    window.drawPlayerWizard(
      ctx, 60, H / 2,
      this.currentSpellColor,
      this.isCasting,
      floatOffset
    );

    // Shield
    window.drawShieldEffect(ctx, 60, H / 2, this.shieldActive, Date.now() / 500);

    // Vortex
    window.drawVortexEffect(ctx, W / 2, H / 2, this.vortexActive, this.vortexRotation);

    // Projectiles
    for (const proj of this.projectiles) {
      if (proj.active) proj.draw(ctx);
    }

    // Enemies
    for (const e of this.enemies) {
      e.draw(ctx);
    }

    // Particles
    this.particles.draw(ctx);

    // Floating texts
    window.drawFloatingTexts(ctx, this.floatingTexts);

    // Wave announcement
    window.drawWaveAnnouncement(ctx, this.waveAnnouncement.text, this.waveAnnouncement.alpha);

    // Screen flash
    if (this.flashActive && this.flashAlpha > 0) {
      window.drawScreenFlash(ctx, this.flashColor, this.flashAlpha);
    }

    ctx.restore();

    // Pip canvas
    this._drawPip();
  }

  _drawPip() {
    const pipCanvas = document.getElementById("pip-canvas");
    if (!pipCanvas) return;
    const pipCtx = pipCanvas.getContext("2d");
    const videoEl = document.getElementById("camera-feed");
    pipCanvas.width = pipCanvas.offsetWidth || 200;
    pipCanvas.height = pipCanvas.offsetHeight || 150;
    if (videoEl && videoEl.readyState >= 2) {
      pipCtx.drawImage(videoEl, 0, 0, pipCanvas.width, pipCanvas.height);
    } else {
      pipCtx.fillStyle = "#111";
      pipCtx.fillRect(0, 0, pipCanvas.width, pipCanvas.height);
    }
  }
}

// Expose globally
window.Game = Game;
console.log("[Engine] game-engine.js loaded ✓");
